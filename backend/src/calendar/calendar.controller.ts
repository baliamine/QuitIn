import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { randomBytes } from 'crypto';
import { CalendarService } from './calendar.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { ConfigService } from '@nestjs/config';

const CALENDAR_STATE_COOKIE = 'quitin_calendar_state';

@Controller('calendar/google')
export class CalendarController {
  constructor(
    private readonly calendar: CalendarService,
    private readonly config: ConfigService,
  ) {}

  @Get('status')
  status(@CurrentUser('id') userId: string) {
    return this.calendar.status(userId);
  }

  @Get('start')
  start(
    @CurrentUser('id') userId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const nonce = randomBytes(24).toString('hex');
    res.cookie(CALENDAR_STATE_COOKIE, nonce, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 10 * 60 * 1000,
    });
    return { url: this.calendar.startUrl(userId, nonce) };
  }

  @Public()
  @Get('callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const frontend = this.config.get<string>('FRONTEND_URL', 'http://localhost:3000');
    const expectedNonce = req.cookies?.[CALENDAR_STATE_COOKIE];
    res.clearCookie(CALENDAR_STATE_COOKIE, { path: '/' });
    if (error || !code || !state || !expectedNonce) {
      res.redirect(`${frontend}/settings?calendar=error`);
      return;
    }
    try {
      await this.calendar.connect(state, code, expectedNonce);
      res.redirect(`${frontend}/settings?calendar=connected`);
    } catch {
      res.redirect(`${frontend}/settings?calendar=error`);
    }
  }
}
