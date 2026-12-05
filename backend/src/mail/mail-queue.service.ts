import { Injectable, Logger } from '@nestjs/common';
import { MailService } from '../auth/mail.service';

interface QueuedMail {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

/**
 * In-process mail queue. The project has no Redis or BullMQ dependency, so
 * messages are handed off the request thread and sent one at a time through
 * the existing MailService (SMTP, Resend, or the dev log).
 */
@Injectable()
export class MailQueueService {
  private readonly logger = new Logger(MailQueueService.name);
  private chain: Promise<void> = Promise.resolve();

  constructor(private readonly mail: MailService) {}

  enqueue(input: QueuedMail) {
    this.chain = this.chain
      .then(() => this.mail.send(input))
      .then(() => undefined)
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Unknown mail error';
        this.logger.error(`Queued mail to ${input.to} failed: ${message}`);
      });
  }
}
