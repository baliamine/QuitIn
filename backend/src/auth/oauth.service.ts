import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { unusablePasswordHash } from './password';
import { NotificationsService } from '../notifications/notifications.service';

export type OAuthProvider = 'google' | 'facebook';

const FACEBOOK_GRAPH = 'https://graph.facebook.com/v22.0';

interface OAuthProfile {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string;
  emailVerified?: boolean;
  name: string;
  avatarUrl?: string | null;
}

@Injectable()
export class OAuthService {
  private readonly logger = new Logger(OAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  private credentials(provider: OAuthProvider) {
    if (provider === 'google') {
      return {
        clientId: this.config.get<string>('GOOGLE_CLIENT_ID', ''),
        clientSecret: this.config.get<string>('GOOGLE_CLIENT_SECRET', ''),
      };
    }
    return {
      clientId: this.config.get<string>('FACEBOOK_APP_ID', ''),
      clientSecret: this.config.get<string>('FACEBOOK_APP_SECRET', ''),
    };
  }

  isConfigured(provider: OAuthProvider) {
    const { clientId, clientSecret } = this.credentials(provider);
    return Boolean(clientId && clientSecret);
  }

  callbackUrl(provider: OAuthProvider) {
    const configured = this.config.get<string>('OAUTH_CALLBACK_BASE', '').trim().replace(/\/$/, '');
    const frontend = (this.config.get<string>('FRONTEND_URL', 'http://localhost:3000').split(',')[0] || '')
      .trim()
      .replace(/\/$/, '');
    const base = this.browserCallbackBase(configured, frontend);
    if (!base) {
      throw new ServiceUnavailableException('Set FRONTEND_URL to the public site address');
    }
    return `${base}/api/auth/oauth/${provider}/callback`;
  }

  /**
   * Facebook and Google send the browser to this origin. It has to be the site,
   * because the site proxies /api and holds the login cookie. An API-only
   * origin (a different host or port) drops that cookie.
   */
  private browserCallbackBase(configured: string, frontend: string): string {
    if (!configured) return frontend;
    if (!frontend) return configured;
    try {
      if (new URL(configured).host !== new URL(frontend).host) return frontend;
    } catch {
      return frontend;
    }
    return configured;
  }

  authorizationUrl(provider: OAuthProvider, state: string) {
    if (!this.isConfigured(provider)) {
      throw new ServiceUnavailableException(`${provider} login is not configured`);
    }
    const { clientId } = this.credentials(provider);
    const redirectUri = encodeURIComponent(this.callbackUrl(provider));

    if (provider === 'google') {
      return (
        'https://accounts.google.com/o/oauth2/v2/auth' +
        `?client_id=${encodeURIComponent(clientId)}` +
        `&redirect_uri=${redirectUri}` +
        '&response_type=code' +
        '&scope=openid%20email%20profile' +
        `&state=${encodeURIComponent(state)}` +
        '&prompt=select_account'
      );
    }

    return (
      'https://www.facebook.com/v22.0/dialog/oauth' +
      `?client_id=${encodeURIComponent(clientId)}` +
      `&redirect_uri=${redirectUri}` +
      '&response_type=code' +
      '&scope=email,public_profile' +
      `&state=${encodeURIComponent(state)}`
    );
  }

  private async exchangeCode(provider: OAuthProvider, code: string) {
    const { clientId, clientSecret } = this.credentials(provider);
    const redirectUri = this.callbackUrl(provider);

    if (provider === 'google') {
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      if (!res.ok) {
        this.logger.error(`Google token exchange failed: ${await res.text()}`);
        throw new BadRequestException('Google authentication failed');
      }
      const data = (await res.json()) as { access_token?: string };
      if (!data.access_token) throw new BadRequestException('Google authentication failed');

      const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${data.access_token}` },
      });
      if (!infoRes.ok) throw new BadRequestException('Could not load your Google profile');
      const info = (await infoRes.json()) as {
        sub: string;
        email?: string;
        email_verified?: boolean;
        name?: string;
        picture?: string;
      };
      return {
        providerAccountId: info.sub,
        email: info.email ?? '',
        emailVerified: info.email_verified === true,
        name: info.name ?? info.email?.split('@')[0] ?? 'QUITIN member',
        avatarUrl: info.picture ?? null,
      };
    }

    const tokenRes = await fetch(`${FACEBOOK_GRAPH}/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code,
      }),
      signal: AbortSignal.timeout(12_000),
    });
    const tokenBody = await tokenRes.text();
    if (!tokenRes.ok) {
      this.logger.error(`Facebook token exchange failed: ${tokenBody}`);
      throw new BadRequestException(this.facebookError(tokenBody, 'Facebook authentication failed'));
    }
    const tokenData = JSON.parse(tokenBody) as { access_token?: string; error?: { message?: string } };
    if (!tokenData.access_token) {
      throw new BadRequestException(tokenData.error?.message || 'Facebook authentication failed');
    }

    const proof = createHmac('sha256', clientSecret).update(tokenData.access_token).digest('hex');
    const infoUrl =
      `${FACEBOOK_GRAPH}/me?fields=id,name,email` +
      `&access_token=${encodeURIComponent(tokenData.access_token)}` +
      `&appsecret_proof=${proof}`;
    const infoRes = await fetch(infoUrl, { signal: AbortSignal.timeout(12_000) });
    const infoBody = await infoRes.text();
    if (!infoRes.ok) {
      this.logger.error(`Facebook profile failed: ${infoBody}`);
      throw new BadRequestException(this.facebookError(infoBody, 'Could not load your Facebook profile'));
    }
    const info = JSON.parse(infoBody) as { id: string; name?: string; email?: string };
    let avatarUrl: string | null = null;
    try {
      const pictureRes = await fetch(
        `${FACEBOOK_GRAPH}/me/picture?type=large&redirect=false` +
          `&access_token=${encodeURIComponent(tokenData.access_token)}` +
          `&appsecret_proof=${proof}`,
        { signal: AbortSignal.timeout(8_000) },
      );
      if (pictureRes.ok) {
        const picture = (await pictureRes.json()) as { data?: { url?: string } };
        avatarUrl = picture.data?.url ?? null;
      }
    } catch {
      avatarUrl = null;
    }
    return {
      providerAccountId: info.id,
      email: info.email ?? '',
      // Facebook only returns an email after the user grants it; treat that as verified.
      emailVerified: Boolean(info.email),
      name: info.name ?? 'QUITIN member',
      avatarUrl,
    };
  }

  private facebookError(body: string, fallback: string): string {
    try {
      const parsed = JSON.parse(body) as { error?: { message?: string } };
      const message = parsed.error?.message?.trim();
      if (message) return message.slice(0, 180);
    } catch {
      // Facebook sometimes returns a plain-text error page.
    }
    return fallback;
  }

  private async uniqueUsername(email: string, name: string) {
    const base =
      email
        .split('@')[0]
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 20) ||
      name
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 20) ||
      'member';

    let candidate = base.length >= 3 ? base : `${base}user`;
    for (let i = 0; i < 20; i += 1) {
      const taken = await this.prisma.user.findUnique({
        where: { username: candidate },
        select: { id: true },
      });
      if (!taken) return candidate;
      candidate = `${base}${Math.floor(1000 + Math.random() * 9000)}`;
    }
    return `${base}${randomBytes(3).toString('hex')}`;
  }

  async loginWithCode(provider: OAuthProvider, code: string) {
    if (!this.isConfigured(provider)) {
      throw new ServiceUnavailableException(`${provider} login is not configured`);
    }
    const raw = await this.exchangeCode(provider, code);
    if (!raw.email) {
      throw new BadRequestException(
        'Your provider did not share an email address. Please use email and password instead.',
      );
    }
    const email = raw.email.toLowerCase();
    const profile: OAuthProfile = { ...raw, provider, email };

    const linked = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider,
          providerAccountId: profile.providerAccountId,
        },
      },
      include: { user: true },
    });
    if (linked) return linked.user;

    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      if (!profile.emailVerified || !existingUser.emailVerifiedAt) {
        throw new BadRequestException(
          'An account with this email already exists. Log in with your password, then connect this provider from Settings.',
        );
      }
      await this.prisma.oAuthAccount.create({
        data: {
          userId: existingUser.id,
          provider,
          providerAccountId: profile.providerAccountId,
        },
      });
      return existingUser;
    }

    if (!profile.emailVerified) {
      throw new BadRequestException('Your provider did not confirm this email address.');
    }

    const username = await this.uniqueUsername(email, profile.name);
    const user = await this.prisma.user.create({
      data: {
        email,
        username,
        passwordHash: unusablePasswordHash(),
        emailVerifiedAt: new Date(),
        profile: {
          create: {
            fullName: profile.name,
            avatarUrl: profile.avatarUrl ?? null,
          },
        },
        oauthAccounts: {
          create: { provider, providerAccountId: profile.providerAccountId },
        },
      },
    });

    void this.notifications
      .create(user.id, {
        type: 'WELCOME',
        message: 'Welcome to QUITIN! Complete your profile to get started.',
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'notification failed';
        this.logger.warn(`Welcome notification was not saved: ${message}`);
      });

    return user;
  }
}
