import { ApplicationStatus, InterviewFormat } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ScreeningAnswerInput {
  @IsString()
  @IsNotEmpty()
  questionId: string;

  @IsString()
  @MaxLength(2000)
  answer: string;
}

export class SaveDraftDto {
  @IsString()
  @IsNotEmpty()
  jobId: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5)
  step?: number;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  coverLetter?: string;

  @IsOptional()
  @IsString()
  documentId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => ScreeningAnswerInput)
  answers?: ScreeningAnswerInput[];
}

export class ReviewApplicationDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  note?: string;
}

export class ApplicationMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  content: string;

  @IsOptional()
  @IsString()
  documentId?: string;
}

export class BulkStatusDto {
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  applicationIds: string[];

  @IsEnum([
    ApplicationStatus.REVIEWED,
    ApplicationStatus.SHORTLISTED,
    ApplicationStatus.INTERVIEW,
    ApplicationStatus.INTERVIEW_COMPLETED,
    ApplicationStatus.ACCEPTED,
    ApplicationStatus.HIRED,
    ApplicationStatus.REJECTED,
  ])
  status: ApplicationStatus;
}

export class ScheduleInterviewDto {
  @IsString()
  @IsNotEmpty()
  applicationId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  message: string;

  @IsString()
  @IsNotEmpty()
  scheduledAt: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(240)
  durationMins?: number;

  @IsOptional()
  @IsString()
  endsAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  timezone?: string;

  @IsOptional()
  @IsEnum(InterviewFormat)
  format?: InterviewFormat;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  meetingUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  instructions?: string;
}
