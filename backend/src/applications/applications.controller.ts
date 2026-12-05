import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { ApplicationsService } from './applications.service';
import {
  ApplicationMessageDto,
  BulkStatusDto,
  ReviewApplicationDto,
  SaveDraftDto,
} from './dto/application.dto';

@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Get('dashboard')
  dashboard(@CurrentUser('id') userId: string) {
    return this.applications.dashboard(userId);
  }

  @Roles(UserRole.COMPANY)
  @Get('pipeline')
  pipeline(
    @CurrentUser('id') userId: string,
    @Query('jobId') jobId?: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('sort') sort?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    return this.applications.pipeline(userId, { jobId, q, status, sort, take, skip });
  }

  @Roles(UserRole.JOBSEEKER)
  @Get('mine')
  mine(
    @CurrentUser('id') userId: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    return this.applications.listMine(userId, { q, status, take, skip });
  }

  @Roles(UserRole.JOBSEEKER)
  @Post('drafts')
  saveDraft(@CurrentUser('id') userId: string, @Body() dto: SaveDraftDto) {
    return this.applications.saveDraft(userId, dto);
  }

  @Roles(UserRole.COMPANY)
  @Post('bulk')
  bulk(@CurrentUser('id') userId: string, @Body() dto: BulkStatusDto) {
    return this.applications.bulkStatus(userId, dto);
  }

  @Get(':id')
  get(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.applications.get(userId, id);
  }

  @Roles(UserRole.JOBSEEKER)
  @Post(':id/submit')
  submit(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.applications.submit(userId, id);
  }

  @Roles(UserRole.COMPANY)
  @Patch(':id/review')
  review(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: ReviewApplicationDto,
  ) {
    return this.applications.review(userId, id, dto);
  }

  @Get(':id/messages')
  messages(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    return this.applications.messages(userId, id, take, skip);
  }

  @Post(':id/messages')
  postMessage(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: ApplicationMessageDto,
  ) {
    return this.applications.postMessage(userId, id, dto);
  }
}
