import { Body, Controller, Get, Param, Patch, Post, Res } from '@nestjs/common';
import { InterviewResponse, UserRole } from '@prisma/client';
import { IsEnum } from 'class-validator';
import { Response } from 'express';
import { ScheduleInterviewDto } from '../applications/dto/application.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { InterviewsService } from './interviews.service';

class RespondInterviewDto {
  @IsEnum(InterviewResponse)
  response: InterviewResponse;
}

@Controller('interviews')
export class InterviewsController {
  constructor(private readonly interviews: InterviewsService) {}

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.interviews.list(userId);
  }

  @Roles(UserRole.COMPANY)
  @Post()
  schedule(@CurrentUser('id') userId: string, @Body() dto: ScheduleInterviewDto) {
    return this.interviews.schedule(userId, dto);
  }

  @Get(':id/ics')
  async ics(@CurrentUser('id') userId: string, @Param('id') id: string, @Res() res: Response) {
    const file = await this.interviews.ics(userId, id);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.body);
  }

  @Roles(UserRole.JOBSEEKER)
  @Post(':id/respond')
  respond(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: RespondInterviewDto,
  ) {
    return this.interviews.respond(userId, id, dto.response);
  }

  @Roles(UserRole.COMPANY)
  @Post(':id/cancel')
  cancel(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.interviews.cancel(userId, id);
  }

  @Roles(UserRole.COMPANY)
  @Patch(':id')
  reschedule(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: ScheduleInterviewDto,
  ) {
    return this.interviews.reschedule(userId, id, dto);
  }

  @Roles(UserRole.COMPANY)
  @Post(':id/calendar')
  retryCalendar(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.interviews.retryCalendar(userId, id);
  }
}
