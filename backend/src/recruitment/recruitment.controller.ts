import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RecruitmentService } from './recruitment.service';

class AnalyzeCvDto {
  @IsString()
  documentId: string;

  @IsOptional()
  @IsBoolean()
  fast?: boolean;
}

class ImproveCvDto {
  @IsString()
  documentId: string;

  @IsIn(['summary', 'experience', 'skills'])
  section: 'summary' | 'experience' | 'skills';
}

class AssistDto {
  @IsIn(['activity', 'improve_job', 'screening_questions', 'summarize_application', 'interview_questions'])
  task: string;

  @IsOptional()
  @IsString()
  jobId?: string;

  @IsOptional()
  @IsString()
  applicationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  text?: string;
}

@Controller('recruitment')
export class RecruitmentController {
  constructor(private readonly recruitment: RecruitmentService) {}

  @Roles(UserRole.JOBSEEKER)
  @Post('cv/analyze')
  analyzeCv(@CurrentUser('id') userId: string, @Body() dto: AnalyzeCvDto) {
    return this.recruitment.analyzeCv(userId, dto.documentId, dto.fast === true);
  }

  @Roles(UserRole.JOBSEEKER)
  @Post('cv/improve')
  improveCv(@CurrentUser('id') userId: string, @Body() dto: ImproveCvDto) {
    return this.recruitment.improveCv(userId, dto.documentId, dto.section);
  }

  @Roles(UserRole.COMPANY)
  @Post('applications/:id/analyze')
  analyzeApplication(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.recruitment.analyzeApplication(userId, id);
  }

  @Roles(UserRole.JOBSEEKER)
  @Get('matches')
  matches(
    @CurrentUser('id') userId: string,
    @Query('documentId') documentId?: string,
    @Query('fast') fast?: string,
  ) {
    const id = typeof documentId === 'string' && documentId.trim() ? documentId.trim() : undefined;
    return this.recruitment.recommendJobs(userId, id, fast === '1' || fast === 'true');
  }

  @Roles(UserRole.COMPANY)
  @Get('jobs/:jobId/rank')
  rank(@CurrentUser('id') userId: string, @Param('jobId') jobId: string) {
    return this.recruitment.rankApplicants(userId, jobId);
  }

  @Roles(UserRole.COMPANY)
  @Post('assist')
  assist(@CurrentUser('id') userId: string, @Body() dto: AssistDto) {
    return this.recruitment.assist(userId, dto);
  }

  @Roles(UserRole.JOBSEEKER)
  @Get('saved/jobs')
  savedJobs(@CurrentUser('id') userId: string) {
    return this.recruitment.listSavedJobs(userId);
  }

  @Roles(UserRole.JOBSEEKER)
  @Post('saved/jobs/:jobId')
  saveJob(@CurrentUser('id') userId: string, @Param('jobId') jobId: string) {
    return this.recruitment.saveJob(userId, jobId);
  }

  @Roles(UserRole.JOBSEEKER)
  @Delete('saved/jobs/:jobId')
  unsaveJob(@CurrentUser('id') userId: string, @Param('jobId') jobId: string) {
    return this.recruitment.unsaveJob(userId, jobId);
  }

  @Roles(UserRole.COMPANY)
  @Get('saved/candidates')
  savedCandidates(@CurrentUser('id') userId: string) {
    return this.recruitment.listSavedCandidates(userId);
  }

  @Roles(UserRole.COMPANY)
  @Post('saved/candidates/:candidateId')
  saveCandidate(@CurrentUser('id') userId: string, @Param('candidateId') candidateId: string) {
    return this.recruitment.saveCandidate(userId, candidateId);
  }

  @Roles(UserRole.COMPANY)
  @Delete('saved/candidates/:candidateId')
  unsaveCandidate(@CurrentUser('id') userId: string, @Param('candidateId') candidateId: string) {
    return this.recruitment.unsaveCandidate(userId, candidateId);
  }
}
