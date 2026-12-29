import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { readSession, writeSession } from './session-cache';

export interface JwtPayload {
  sub: string;
  email: string;
  username: string;
  purpose?: string;
  tv?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const cookieName = config.get<string>('COOKIE_NAME', 'quitin_token');
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (req: Request) => req?.cookies?.[cookieName] ?? null,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET', 'dev-secret'),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    // Session cookies must not carry a purpose. Socket and document tokens are
    // scoped credentials and cannot open the rest of the HTTP API.
    if (!payload?.sub || payload.purpose) {
      throw new UnauthorizedException();
    }
    const cached = readSession(payload.sub);
    if (cached && (payload.tv ?? 0) === cached.tokenVersion) {
      return { id: cached.id, email: cached.email, username: cached.username, role: cached.role };
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, username: true, role: true, tokenVersion: true },
    });
    if (!user || (payload.tv ?? 0) !== user.tokenVersion) {
      throw new UnauthorizedException();
    }
    writeSession(user);
    return { id: user.id, email: user.email, username: user.username, role: user.role };
  }
}
