import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { EmailTokenType } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '@prisma/client';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { MailService } from './mail.service';
import { hashPassword, isPasswordCredential, verifyPassword } from './password';
import { browserOrigins, primaryFrontendUrl } from '../common/origins';
import { forgetSession } from './session-cache';

const PUBLIC_USER_FIELDS = {
  id: true,
  email: true,
  pendingEmail: true,
  username: true,
  role: true,
  emailVerifiedAt: true,
  lastActiveAt: true,
  createdAt: true,
  profile: {
    select: {
      avatarUrl: true,
      fullName: true,
      headline: true,
      bio: true,
      location: true,
      website: true,
      company: true,
      visibility: true,
      messagingPermission: true,
    },
  },
} as const;

const PUBLIC_USER_SELECT = {
  ...PUBLIC_USER_FIELDS,
  _count: {
    select: { posts: true, followers: true, following: true },
  },
} as const;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
  ) {}

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private async createEmailToken(userId: string, type: EmailTokenType, ttlMs: number) {
    const raw = randomBytes(32).toString('hex');
    await this.prisma.emailToken.deleteMany({
      where: { userId, type, usedAt: null },
    });
    await this.prisma.emailToken.create({
      data: {
        userId,
        type,
        tokenHash: this.hashToken(raw),
        expiresAt: new Date(Date.now() + ttlMs),
      },
    });
    return raw;
  }

  private async consumeEmailToken(raw: string, type: EmailTokenType) {
    const token = await this.prisma.emailToken.findFirst({
      where: { tokenHash: this.hashToken(raw) },
      include: {
        user: {
          select: { id: true, email: true, pendingEmail: true, username: true },
        },
      },
    });
    if (!token || token.type !== type || token.usedAt || token.expiresAt < new Date()) {
      throw new BadRequestException('This link is invalid or has expired');
    }
    const consumed = await this.prisma.emailToken.updateMany({
      where: { id: token.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new BadRequestException('This link is invalid or has expired');
    }
    return token;
  }

  async register(dto: RegisterDto) {
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }

    const email = dto.email.toLowerCase().trim();
    const username = dto.username.toLowerCase().trim();

    // Hashing overlaps the uniqueness lookup. A duplicate still fails fast
    // without waiting for the hash to finish.
    const passwordHashPromise = hashPassword(dto.password);
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { username }] },
      select: { email: true, username: true },
    });
    if (existing) {
      void passwordHashPromise.catch(() => undefined);
      if (existing.email === email) {
        throw new ConflictException('An account with this email already exists');
      }
      throw new ConflictException('This username is already taken');
    }

    const passwordHash = await passwordHashPromise;

    // Local development can auto-verify when mail is not configured. Production
    // must keep the address pending until the user confirms it.
    const autoVerify =
      !this.mail.isConfigured && this.config.get<string>('NODE_ENV') !== 'production';

    const created = await this.prisma.user.create({
      data: {
        email,
        username,
        role: dto.role ?? 'JOBSEEKER',
        passwordHash,
        emailVerifiedAt: autoVerify ? new Date() : null,
        profile: {
          create:
            dto.role === 'COMPANY'
              ? { company: dto.name.trim() }
              : { fullName: dto.name.trim() },
        },
      },
      select: { ...PUBLIC_USER_FIELDS, passwordHash: true },
    });
    // A brand-new account has no posts or follows. Skip the three COUNT queries.
    const user = this.toPublicUser({ ...created, _count: { posts: 0, followers: 0, following: 0 } });

    void this.notifications
      .create(user.id, {
        type: NotificationType.WELCOME,
        message: 'Welcome to QUITIN! Complete your profile to get started.',
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'notification failed';
        this.logger.warn(`Welcome notification was not saved: ${message}`);
      });

    let emailVerificationSent = false;
    if (!autoVerify) {
      const token = await this.createEmailToken(
        user.id,
        EmailTokenType.VERIFY_EMAIL,
        24 * 60 * 60 * 1000,
      );
      // The token is stored before we respond. SMTP/Resend must not hold the
      // request open; a failed send is logged and the user can resend.
      if (this.mail.isConfigured) {
        emailVerificationSent = true;
        void this.mail.sendVerificationEmail(email, username, token).then((sent) => {
          if (!sent) this.logger.warn(`Verification email for ${email} was not accepted`);
        });
      }
    }

    return { user, emailVerificationSent };
  }

  async authenticate(dto: LoginDto) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { ...PUBLIC_USER_SELECT, passwordHash: true },
    });

    if (!user || !(await verifyPassword(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.toPublicUser(user);
  }

  async validateUser(dto: LoginDto) {
    const user = await this.authenticate(dto);
    return { id: user.id, email: user.email, username: user.username };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { ...PUBLIC_USER_SELECT, passwordHash: true, tokenVersion: true },
    });
    if (!user) throw new UnauthorizedException();
    return this.toPublicUser(user);
  }

  private toPublicUser<T extends { passwordHash?: string; tokenVersion?: number }>(user: T) {
    const { passwordHash, tokenVersion: _tokenVersion, ...safe } = user;
    return {
      ...safe,
      hasPassword: isPasswordCredential(passwordHash),
    };
  }

  private resetAppUrl(requestOrigin?: string) {
    const origin = (requestOrigin || '').trim().replace(/\/$/, '');
    if (origin && browserOrigins().includes(origin)) return origin;
    return primaryFrontendUrl();
  }

  async forgotPassword(emailInput: string, requestOrigin?: string) {
    const email = emailInput.toLowerCase().trim();
    const generic = 'If that email exists, a reset link has been sent.';

    // Same response for every address, so this does not reveal which accounts exist.
    if (!this.mail.isConfigured && this.config.get<string>('NODE_ENV') === 'production') {
      return {
        success: true,
        sent: false,
        message: 'Password reset email is not set up on this server yet.',
      };
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, username: true },
    });

    // Unknown addresses get the same success response as a delivered email.
    if (!user) {
      return { success: true, sent: true, message: generic };
    }

    // Keep the public response identical when mail fails for a real account.
    const hideSendFailure = this.config.get<string>('NODE_ENV') === 'production';

    const token = await this.createEmailToken(
      user.id,
      EmailTokenType.RESET_PASSWORD,
      60 * 60 * 1000,
    );
    const sent = this.mail.isConfigured
      ? await this.mail.sendPasswordResetEmail(
          user.email,
          user.username,
          token,
          this.resetAppUrl(requestOrigin),
        )
      : false;

    return {
      success: true,
      sent: hideSendFailure ? true : sent,
      message: sent || hideSendFailure ? generic : 'We could not send the reset email. Please try again in a moment.',
      // Only exposed in development when the email was not delivered, so the
      // flow can be tested end-to-end without external credentials.
      ...(!sent && this.config.get<string>('NODE_ENV') !== 'production'
        ? { devResetToken: token }
        : {}),
    };
  }

  async resetPassword(token: string, password: string, confirmPassword: string) {
    if (password !== confirmPassword) {
      throw new BadRequestException('Passwords do not match');
    }
    const record = await this.consumeEmailToken(token, EmailTokenType.RESET_PASSWORD);
    const passwordHash = await hashPassword(password);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash, tokenVersion: { increment: 1 } },
      }),
      this.prisma.emailToken.deleteMany({
        where: { userId: record.userId, type: EmailTokenType.RESET_PASSWORD },
      }),
    ]);
    forgetSession(record.userId);
    return { success: true };
  }

  async verifyEmail(token: string) {
    const record = await this.consumeEmailToken(token, EmailTokenType.VERIFY_EMAIL);
    await this.prisma.user.update({
      where: { id: record.userId },
      data: { emailVerifiedAt: new Date() },
    });
    return { success: true };
  }

  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, username: true, emailVerifiedAt: true },
    });
    if (!user) throw new UnauthorizedException();
    if (user.emailVerifiedAt) {
      throw new BadRequestException('Your email is already verified');
    }
    if (!this.mail.isConfigured) {
      // Nothing to resend without a provider; verify immediately in development.
      await this.prisma.user.update({
        where: { id: userId },
        data: { emailVerifiedAt: new Date() },
      });
      return { success: true, sent: false, autoVerified: true };
    }
    const token = await this.createEmailToken(
      user.id,
      EmailTokenType.VERIFY_EMAIL,
      24 * 60 * 60 * 1000,
    );
    const sent = await this.mail.sendVerificationEmail(user.email, user.username, token);
    return { success: true, sent };
  }

  async changePassword(userId: string, currentPassword: string | undefined, newPassword: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!user) throw new UnauthorizedException();

    if (isPasswordCredential(user.passwordHash)) {
      if (!currentPassword) {
        throw new BadRequestException('Enter your current password');
      }
      const valid = await verifyPassword(currentPassword, user.passwordHash);
      if (!valid) throw new BadRequestException('Your current password is incorrect');
      if (currentPassword === newPassword) {
        throw new BadRequestException('Choose a password different from your current one');
      }
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await hashPassword(newPassword),
        tokenVersion: { increment: 1 },
      },
    });
    forgetSession(userId);
    return { success: true };
  }

  async changeEmail(userId: string, emailInput: string, currentPassword?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        passwordHash: true,
        pendingEmail: true,
      },
    });
    if (!user) throw new UnauthorizedException();

    const email = emailInput.toLowerCase().trim();
    if (email === user.email) {
      throw new BadRequestException('This is already your email address');
    }

    const taken = await this.prisma.user.findFirst({
      where: {
        id: { not: userId },
        OR: [{ email }, { pendingEmail: email }],
      },
      select: { id: true },
    });
    if (taken) throw new ConflictException('That email address is already in use');

    if (isPasswordCredential(user.passwordHash)) {
      if (!currentPassword) {
        throw new BadRequestException('Enter your current password to change your email');
      }
      const valid = await verifyPassword(currentPassword, user.passwordHash);
      if (!valid) throw new BadRequestException('Your current password is incorrect');
    } else if (currentPassword) {
      throw new BadRequestException('This account uses social sign-in and has no password');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { pendingEmail: email },
    });

    const token = await this.createEmailToken(
      userId,
      EmailTokenType.CHANGE_EMAIL,
      24 * 60 * 60 * 1000,
    );
    const sent = await this.mail.sendEmailChangeVerificationEmail(
      email,
      user.username,
      token,
      user.email,
    );

    // Local development has no mail provider; apply the change so the flow can
    // still be tested end to end without external credentials.
    if (!this.mail.isConfigured && this.config.get<string>('NODE_ENV') !== 'production') {
      const applied = await this.confirmEmailChange(token);
      return { success: true, sent: false, autoApplied: true, email: applied.email };
    }

    return {
      success: true,
      sent,
      pendingEmail: email,
      ...(!sent && this.config.get<string>('NODE_ENV') !== 'production' ? { devToken: token } : {}),
    };
  }

  async confirmEmailChange(rawToken: string) {
    const record = await this.consumeEmailToken(rawToken, EmailTokenType.CHANGE_EMAIL);
    const pendingEmail = record.user.pendingEmail;
    if (!pendingEmail) {
      throw new BadRequestException('This email change is no longer valid');
    }

    const taken = await this.prisma.user.findFirst({
      where: { email: pendingEmail, id: { not: record.userId } },
      select: { id: true },
    });
    if (taken) throw new ConflictException('That email address is already in use');

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.user.updateMany({
        where: { pendingEmail, id: { not: record.userId } },
        data: { pendingEmail: null },
      });
      await tx.emailToken.deleteMany({
        where: { userId: record.userId, type: EmailTokenType.CHANGE_EMAIL },
      });
      return tx.user.update({
        where: { id: record.userId },
        data: {
          email: pendingEmail,
          pendingEmail: null,
          emailVerifiedAt: new Date(),
        },
        select: { email: true, username: true },
      });
    });

    return { success: true, email: updated.email };
  }

  async logout(userId: string) {
    await this.prisma.user.updateMany({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
    forgetSession(userId);
  }

  async signToken(payload: { id: string; email: string; username: string }) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.id },
      select: { tokenVersion: true },
    });
    return this.jwt.sign({
      sub: payload.id,
      email: payload.email,
      username: payload.username,
      tv: user?.tokenVersion ?? 0,
    });
  }

  /**
   * Short-lived token for the Socket.IO handshake. The session cookie stays
   * on the frontend host (the Next.js proxy), so a browser on another origin
   * cannot send it to this API. The gateway accepts this token via `auth.token`.
   * It is not a session cookie and is rejected by the HTTP JWT strategy.
   */
  async signSocketToken(payload: { id: string; email: string; username: string }) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.id },
      select: { tokenVersion: true },
    });
    return this.jwt.sign(
      {
        sub: payload.id,
        email: payload.email,
        username: payload.username,
        purpose: 'socket',
        tv: user?.tokenVersion ?? 0,
      },
      { expiresIn: '15m' },
    );
  }

  getCookieOptions(rememberMe = false) {
    const isProd = this.config.get<string>('NODE_ENV') === 'production';
    return {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: rememberMe ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000,
    };
  }

  get cookieName() {
    return this.config.get<string>('COOKIE_NAME', 'quitin_token');
  }

  // Used by the WebSocket gateway to authenticate handshake cookies.
  async verifyToken(token: string) {
    try {
      const payload = await this.jwt.verifyAsync<{
        sub?: string;
        email?: string;
        username?: string;
        purpose?: string;
        tv?: number;
      }>(token);
      if (!payload?.sub) return null;
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { tokenVersion: true },
      });
      if (!user || (payload.tv ?? 0) !== user.tokenVersion) return null;
      if (payload.purpose && payload.purpose !== 'socket') return null;
      return payload;
    } catch {
      return null;
    }
  }
}
