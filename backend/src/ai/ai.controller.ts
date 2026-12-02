import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { AiService } from './ai.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import {
  CreateAiConversationDto,
  RenameAiConversationDto,
  SendAiMessageDto,
} from './dto/ai.dto';

@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('conversations')
  list(@CurrentUser('id') userId: string, @Query('q') q?: string) {
    return this.ai.listConversations(userId, q);
  }

  @Post('conversations')
  create(@CurrentUser('id') userId: string, @Body() dto: CreateAiConversationDto) {
    return this.ai.createConversation(userId, dto.title);
  }

  @Get('shared/:token')
  @Public()
  getShared(@Param('token') token: string) {
    return this.ai.getShared(token);
  }

  @Get('conversations/:id')
  get(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ai.getConversation(userId, id);
  }

  @Patch('conversations/:id')
  rename(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: RenameAiConversationDto,
  ) {
    return this.ai.renameConversation(userId, id, dto.title);
  }

  @Post('conversations/:id/messages')
  send(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: SendAiMessageDto,
  ) {
    return this.ai.sendMessage(userId, id, dto);
  }

  @Post('conversations/:id/messages/stream')
  @HttpCode(200)
  async sendStream(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto: SendAiMessageDto,
    @Req() req: ExpressRequest,
    @Res() res: ExpressResponse,
  ) {
    await this.streamSse(req, res, (signal, onToken) =>
      this.ai.sendMessageStream(userId, id, dto, onToken, signal),
    );
  }

  @Post('conversations/:id/regenerate')
  regenerate(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ai.regenerate(userId, id);
  }

  @Post('conversations/:id/regenerate/stream')
  @HttpCode(200)
  async regenerateStream(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Req() req: ExpressRequest,
    @Res() res: ExpressResponse,
  ) {
    await this.streamSse(req, res, (signal, onToken) =>
      this.ai.regenerateStream(userId, id, onToken, signal),
    );
  }

  @Post('conversations/:id/share')
  share(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ai.share(userId, id);
  }

  @Delete('conversations/:id/share')
  unshare(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ai.unshare(userId, id);
  }

  @Delete('conversations/:id')
  remove(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.ai.deleteConversation(userId, id);
  }

  /** Sends model tokens as SSE so users see text as it is generated. */
  private async streamSse(
    req: ExpressRequest,
    res: ExpressResponse,
    run: (signal: AbortSignal, onToken: (token: string) => void) => Promise<unknown>,
  ) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const controller = new AbortController();
    let closed = false;
    const onClose = () => {
      closed = true;
      controller.abort();
    };
    req.on('close', onClose);

    try {
      await run(controller.signal, (token) => {
        if (!closed && !res.writableEnded) {
          res.write(`data: ${JSON.stringify({ token })}\n\n`);
        }
      });
      if (!closed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (err) {
      if (!closed && !res.writableEnded) {
        const message = err instanceof Error ? err.message : 'The assistant could not respond.';
        res.write(`event: error\ndata: ${JSON.stringify({ message })}\n\n`);
        res.end();
      }
    } finally {
      req.off('close', onClose);
    }
  }
}
