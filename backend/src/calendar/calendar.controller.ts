import { Controller, Get, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { CalendarService } from './calendar.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { ConfigService } from '@nestjs/config';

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
  start(@CurrentUser('id') userId: string) {
    return { url: this.calendar.startUrl(userId) };
  }

  @Public()
  @Get('callback')
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('error') error: string,
    @Res() res: Response,
  ) {
    const frontend = this.config.get<string>('FRONTEND_URL', 'http://localhost:3000');
    if (error || !code || !state) {
      res.redirect(`${frontend}/settings?calendar=error`);
      return;
    }
    try {
      await this.calendar.connect(state, code);
      res.redirect(`${frontend}/settings?calendar=connected`);
    } catch {
      res.redirect(`${frontend}/settings?calendar=error`);
    }
  }
}
