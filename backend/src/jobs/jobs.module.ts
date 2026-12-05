import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ApplicationsModule } from '../applications/applications.module';
import { InterviewsModule } from '../interviews/interviews.module';
import { MailModule } from '../mail/mail.module';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

@Module({
  imports: [PrismaModule, NotificationsModule, ApplicationsModule, InterviewsModule, MailModule],
  controllers: [JobsController],
  providers: [JobsService],
})
export class JobsModule {}
