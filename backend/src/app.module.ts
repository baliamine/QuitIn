import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';

import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { PostsModule } from './posts/posts.module';
import { ConversationsModule } from './conversations/conversations.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AiModule } from './ai/ai.module';
import { UploadModule } from './upload/upload.module';
import { CallsModule } from './calls/calls.module';
import { JobsModule } from './jobs/jobs.module';
import { ApplicationsModule } from './applications/applications.module';
import { DocumentsModule } from './documents/documents.module';
import { InterviewsModule } from './interviews/interviews.module';
import { CalendarModule } from './calendar/calendar.module';
import { RecruitmentModule } from './recruitment/recruitment.module';
import { MailModule } from './mail/mail.module';
import { HealthModule } from './health/health.module';
import { MediaStorageModule } from './common/storage/media-storage.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { validateEnv } from './common/config/env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    MediaStorageModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    AuthModule,
    UsersModule,
    PostsModule,
    ConversationsModule,
    NotificationsModule,
    AiModule,
    UploadModule,
    CallsModule,
    JobsModule,
    ApplicationsModule,
    DocumentsModule,
    InterviewsModule,
    CalendarModule,
    RecruitmentModule,
    MailModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
