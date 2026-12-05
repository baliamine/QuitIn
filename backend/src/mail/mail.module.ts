import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MailQueueService } from './mail-queue.service';

@Module({
  imports: [AuthModule],
  providers: [MailQueueService],
  exports: [MailQueueService],
})
export class MailModule {}
