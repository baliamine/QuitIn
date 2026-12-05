import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JobsService } from './jobs.service';
import { ApplicationsService } from '../applications/applications.service';
import { InterviewsService } from '../interviews/interviews.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import {
  ApplyToJobDto,
  CreateJobDto,
  InterviewInvitationDto,
  JobOfferDto,
  UpdateApplicationDto,
  UpdateJobDto,
} from './dto/job.dto';

@Controller('jobs')
export class JobsController {
  constructor(
    private readonly jobs: JobsService,
    private readonly applications: ApplicationsService,
    private readonly interviews: InterviewsService,
  ) {}

  @Get()
  list(
    @CurrentUser('id') userId: string,
    @Query('q') q?: string,
    @Query('location') location?: string,
    @Query('type') type?: string,
    @Query('company') company?: string,
    @Query('sort') sort?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    return this.jobs.list(userId, { q, location, type, company, sort, take, skip });
  }

  @Roles(UserRole.COMPANY)
  @Get('me')
  listMine(
    @CurrentUser('id') userId: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    return this.jobs.listMine(userId, take, skip);
  }

  @Roles(UserRole.JOBSEEKER)
  @Get('me/applications')
  listMyApplications(
    @CurrentUser('id') userId: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    return this.applications.listMine(userId, { q, status, take, skip });
  }

  @Roles(UserRole.COMPANY)
  @Post()
  create(@CurrentUser('id') userId: string, @Body() dto: CreateJobDto) {
    return this.jobs.create(userId, dto);
  }

  @Get(':id')
  get(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.jobs.get(userId, id);
  }

  @Patch(':id')
  update(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() dto: UpdateJobDto) {
    return this.jobs.update(userId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.jobs.remove(userId, id);
  }

  @Roles(UserRole.JOBSEEKER)
  @Post(':id/apply')
  apply(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: ApplyToJobDto,
  ) {
    return this.applications.applyNow(userId, id, dto.coverLetter);
  }

  @Roles(UserRole.JOBSEEKER)
  @Delete(':id/apply')
  withdraw(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.applications.withdraw(userId, id);
  }

  @Roles(UserRole.COMPANY)
  @Get(':id/applications')
  applicants(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('take') take?: string,
    @Query('skip') skip?: string,
  ) {
    return this.applications.listForJob(userId, id, { status, q, sort, take, skip });
  }

  @Roles(UserRole.COMPANY)
  @Patch(':id/applications/:applicationId')
  setStatus(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Param('applicationId') applicationId: string,
    @Body() dto: UpdateApplicationDto,
  ) {
    return this.applications.setStatus(userId, id, applicationId, dto.status);
  }

  @Roles(UserRole.COMPANY)
  @Post(':id/applications/:applicationId/interview')
  inviteToInterview(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Param('applicationId') applicationId: string,
    @Body() dto: InterviewInvitationDto,
  ) {
    if (!dto.scheduledAt) {
      throw new BadRequestException('Choose a date and time for the interview');
    }
    return this.interviews.schedule(
      userId,
      { applicationId, message: dto.message, scheduledAt: dto.scheduledAt },
      id,
    );
  }

  @Roles(UserRole.COMPANY)
  @Post(':id/applications/:applicationId/offer')
  sendOffer(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Param('applicationId') applicationId: string,
    @Body() dto: JobOfferDto,
  ) {
    return this.applications.sendOffer(userId, id, applicationId, dto.message);
  }
}
