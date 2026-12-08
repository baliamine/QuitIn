import {
  BadRequestException,
  ForbiddenException,
  GatewayTimeoutException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';
import { AttachmentType, Prisma } from '@prisma/client';
import { uploadsDir } from '../common/paths';
import { MediaStorage } from '../common/storage/media-storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { AiAttachmentDto } from './dto/ai.dto';

const SYSTEM_PROMPT = `You are QUITIN Assistant, a helpful AI assistant embedded in QUITIN, a professional
social network for developers, students and tech professionals.
Help with technical questions (programming, software engineering, career advice, interview prep),
explain concepts clearly, give practical code examples, and keep answers concise and well structured.
Use Markdown for formatting: short paragraphs, bullet lists, and fenced code blocks with a language tag.
If a question is unrelated to technology or careers, answer briefly and steer back to those topics.`;

const SETUP_MESSAGE = [
  'The AI assistant is not configured yet.',
  '',
  'Set `AI_API_KEY` (and optionally `AI_BASE_URL`, `AI_MODEL` and `AI_TIMEOUT_MS`) in the backend `.env` file to enable real answers. QUITIN works with any OpenAI-compatible API.',
].join('\n');

// Thinking-heavy models can stall indefinitely on long multi-turn prompts.
// Keep the context small and use a fast model by default.
const DEFAULT_AI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_TIMEOUT_MS = 30_000;
const MIN_TIMEOUT_MS = 5_000;
const MAX_TIMEOUT_MS = 120_000;
const MAX_HISTORY_MESSAGES = 8;
const MAX_HISTORY_MESSAGE_CHARS = 4_000;
const MAX_HISTORY_CHARS = 12_000;
const MAX_DOCUMENT_CHARS = 6_000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_IMAGES = 2;

type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string | ContentPart[];
}

const ATTACHMENT_INCLUDE = { orderBy: { createdAt: 'asc' } } satisfies Prisma.AiMessageAttachmentFindManyArgs;

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly media: MediaStorage,
  ) {}

  async listConversations(userId: string, q?: string) {
    const query = q?.trim();
    return this.prisma.aiConversation.findMany({
      where: {
        userId,
        ...(query
          ? {
              OR: [
                { title: { contains: query, mode: 'insensitive' } },
                {
                  messages: {
                    some: { content: { contains: query, mode: 'insensitive' } },
                  },
                },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        messages: { orderBy: { createdAt: 'desc' }, take: 1, include: { attachments: ATTACHMENT_INCLUDE } },
      },
    });
  }

  async createConversation(userId: string, title?: string) {
    return this.prisma.aiConversation.create({
      data: { userId, title: title?.trim() || 'New chat' },
      include: { messages: true },
    });
  }

  async getConversation(userId: string, id: string) {
    const conversation = await this.prisma.aiConversation.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { attachments: ATTACHMENT_INCLUDE },
        },
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');
    if (conversation.userId !== userId) {
      throw new ForbiddenException('You cannot access this conversation');
    }
    return conversation;
  }

  async renameConversation(userId: string, id: string, title: string) {
    await this.getConversation(userId, id);
    return this.prisma.aiConversation.update({
      where: { id },
      data: { title: title.trim() },
    });
  }

  async deleteConversation(userId: string, id: string) {
    await this.getConversation(userId, id);
    await this.prisma.aiConversation.delete({ where: { id } });
    return { success: true };
  }

  async share(userId: string, id: string) {
    const conversation = await this.getConversation(userId, id);
    const token = conversation.shareToken ?? randomBytes(18).toString('base64url');
    await this.prisma.aiConversation.update({
      where: { id },
      data: { shareToken: token, shareEnabled: true },
    });
    return { token, path: `/shared/ai/${token}` };
  }

  async unshare(userId: string, id: string) {
    await this.getConversation(userId, id);
    await this.prisma.aiConversation.update({
      where: { id },
      data: { shareEnabled: false },
    });
    return { success: true };
  }

  async getShared(token: string) {
    const conversation = await this.prisma.aiConversation.findUnique({
      where: { shareToken: token },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { attachments: ATTACHMENT_INCLUDE },
        },
        user: {
          select: {
            username: true,
            profile: { select: { avatarUrl: true, headline: true } },
          },
        },
      },
    });
    if (!conversation || !conversation.shareEnabled) {
      throw new NotFoundException('This shared conversation is not available');
    }
    return {
      id: conversation.id,
      title: conversation.title,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      author: conversation.user,
      messages: conversation.messages,
    };
  }

  private sanitizeAttachments(attachments?: AiAttachmentDto[]) {
    if (!attachments?.length) return [];
    return attachments.map((a) => {
      if (!a.url.startsWith('/uploads/') || a.url.includes('..')) {
        throw new BadRequestException('Invalid attachment URL');
      }
      const type: AttachmentType =
        a.type === 'IMAGE' || (a.type == null && a.mimeType.startsWith('image/'))
          ? 'IMAGE'
          : 'DOCUMENT';
      return { url: a.url, name: a.name, mimeType: a.mimeType, size: a.size, type };
    });
  }

  /** Builds the current user message parts, inlining small images and text documents. */
  private async buildUserContent(
    text: string,
    attachments: { url: string; name: string; mimeType: string; type: AttachmentType }[],
  ): Promise<string | ContentPart[]> {
    const parts: ContentPart[] = [];
    const notes: string[] = [];
    let documentBudget = MAX_DOCUMENT_CHARS;
    let includedImages = 0;

    for (const attachment of attachments) {
      const bytes = await this.readUpload(attachment.url);

      if (attachment.type === 'IMAGE') {
        if (includedImages >= MAX_IMAGES) {
          notes.push(`[Image “${attachment.name}” was omitted to keep the request small.]`);
          continue;
        }
        try {
          if (!bytes) throw new Error('missing');
          if (bytes.length > MAX_IMAGE_BYTES) {
            notes.push(`[Image “${attachment.name}” was too large to include.]`);
            continue;
          }
          parts.push({
            type: 'image_url',
            image_url: { url: `data:${attachment.mimeType};base64,${bytes.toString('base64')}` },
          });
          includedImages += 1;
        } catch {
          notes.push(`[Image “${attachment.name}” could not be read.]`);
        }
        continue;
      }

      const isText =
        attachment.mimeType.startsWith('text/') ||
        /\.(txt|md|csv)$/i.test(attachment.name);
      if (isText && documentBudget > 0) {
        try {
          if (!bytes) throw new Error('missing');
          const raw = bytes.toString('utf8').slice(0, documentBudget);
          documentBudget -= raw.length;
          notes.push(`--- Attached file: ${attachment.name} ---\n${raw}\n--- End of file ---`);
        } catch {
          notes.push(`[Document “${attachment.name}” could not be read.]`);
        }
      } else {
        notes.push(
          `[Document “${attachment.name}” is attached. Its contents were not inlined; ask the user to paste the relevant text if needed.]`,
        );
      }
    }

    const combinedText = [text, ...notes].filter(Boolean).join('\n\n');
    if (combinedText) {
      parts.unshift({ type: 'text', text: combinedText });
    }
    if (parts.length === 0) {
      parts.push({ type: 'text', text: 'Please analyze the attached file.' });
    }
    if (parts.length === 1 && parts[0].type === 'text') {
      return parts[0].text;
    }
    return parts;
  }

  private async readUpload(url: string): Promise<Buffer | null> {
    const relative = url.replace(/^\/uploads\//, '');
    if (!/^(avatars|files)\/[A-Za-z0-9._-]+$/.test(relative)) return null;
    const local = join(uploadsDir(), relative);
    try {
      return readFileSync(local);
    } catch {
      if (!this.media.enabled) return null;
      try {
        const file = await this.media.readPublic(relative);
        return file.buffer;
      } catch {
        return null;
      }
    }
  }

  /**
   * Sends only the recent, bounded history. Long threads were the main cause
   * of provider timeouts with thinking models.
   */
  private historyFor(messages: { role: string; content: string }[]): ChatMessage[] {
    const recent = messages.slice(-MAX_HISTORY_MESSAGES);
    const result: ChatMessage[] = [];
    let total = 0;

    for (const message of [...recent].reverse()) {
      const role = String(message.role).toLowerCase();
      if (role !== 'user' && role !== 'assistant' && role !== 'system') continue;

      const raw = message.content ?? '';
      const content =
        raw.length > MAX_HISTORY_MESSAGE_CHARS
          ? `${raw.slice(0, MAX_HISTORY_MESSAGE_CHARS)}… [truncated]`
          : raw;

      // Always keep the most recent message even if it is unusually large.
      if (result.length > 0 && total + content.length > MAX_HISTORY_CHARS) continue;

      result.unshift({ role, content });
      total += content.length;
    }

    return result;
  }

  private providerConfig() {
    const baseUrl = this.config
      .get<string>('AI_BASE_URL', 'https://api.openai.com/v1')
      .trim()
      .replace(/\/+$/, '');
    const apiKey = this.config.get<string>('AI_API_KEY', '').trim();
    const model = this.config.get<string>('AI_MODEL', '').trim() || DEFAULT_AI_MODEL;
    const configuredTimeout = Number(this.config.get<string>('AI_TIMEOUT_MS', ''));
    const timeoutMs =
      Number.isFinite(configuredTimeout) && configuredTimeout >= MIN_TIMEOUT_MS
        ? Math.min(configuredTimeout, MAX_TIMEOUT_MS)
        : DEFAULT_TIMEOUT_MS;

    return { baseUrl, apiKey, model, timeoutMs };
  }

  private redact(value: string, apiKey: string): string {
    let output = value || '';
    if (apiKey) output = output.split(apiKey).join('[redacted]');
    output = output.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]');
    return output.slice(0, 400);
  }

  private isAbortError(err: unknown): boolean {
    return (
      (err as Error)?.name === 'AbortError' ||
      (err as Error)?.message === 'This operation was aborted'
    );
  }

  private providerFailure(err: unknown, apiKey: string, timeoutMs: number): Error {
    if (err instanceof ServiceUnavailableException || err instanceof GatewayTimeoutException) {
      return err;
    }
    if (this.isAbortError(err)) {
      this.logger.error(`AI provider timed out after ${timeoutMs}ms`);
      return new GatewayTimeoutException(
        'The AI provider took too long to respond. Please try again.',
      );
    }
    this.logger.error(`AI request failed: ${this.redact((err as Error)?.message ?? '', apiKey)}`);
    return new ServiceUnavailableException('Could not reach the AI provider');
  }

  private requestMessages(messages: ChatMessage[]): ChatMessage[] {
    return [{ role: 'system', content: SYSTEM_PROMPT }, ...messages];
  }

  private async callModel(messages: ChatMessage[]): Promise<string> {
    const { baseUrl, apiKey, model, timeoutMs } = this.providerConfig();
    if (!apiKey) return SETUP_MESSAGE;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: this.requestMessages(messages),
          temperature: 0.4,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text();
        this.logger.error(`AI provider error ${res.status}: ${this.redact(text, apiKey)}`);
        throw new ServiceUnavailableException('AI provider returned an error');
      }

      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const reply = data.choices?.[0]?.message?.content?.trim();
      if (!reply) {
        throw new ServiceUnavailableException('AI provider returned an empty response');
      }
      return reply;
    } catch (err) {
      throw this.providerFailure(err, apiKey, timeoutMs);
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Streams token deltas from any OpenAI-compatible provider that supports
   * `stream: true`. The timeout covers the whole stream, not just headers.
   */
  private async *streamModel(
    messages: ChatMessage[],
    externalSignal?: AbortSignal,
  ): AsyncGenerator<string> {
    const { baseUrl, apiKey, model, timeoutMs } = this.providerConfig();
    if (!apiKey) {
      yield SETUP_MESSAGE;
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const forwardAbort = () => controller.abort();
    if (externalSignal?.aborted) controller.abort();
    else externalSignal?.addEventListener('abort', forwardAbort, { once: true });

    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: this.requestMessages(messages),
          temperature: 0.4,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text();
        this.logger.error(`AI provider error ${res.status}: ${this.redact(text, apiKey)}`);
        throw new ServiceUnavailableException('AI provider returned an error');
      }
      if (!res.body) {
        throw new ServiceUnavailableException('AI provider did not return a stream');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() ?? '';

          for (const block of blocks) {
            let data: string | undefined;
            for (const line of block.split('\n')) {
              if (line.startsWith('data:')) {
                data = line.slice(5).trim();
              }
            }
            if (!data || data === '[DONE]') continue;

            try {
              const parsed = JSON.parse(data) as {
                choices?: { delta?: { content?: string } }[];
              };
              const delta = parsed.choices?.[0]?.delta?.content;
              if (delta) yield delta;
            } catch {
              // Ignore malformed/keep-alive SSE frames.
            }
          }
        }
      } finally {
        reader.releaseLock();
      }
    } catch (err) {
      throw this.providerFailure(err, apiKey, timeoutMs);
    } finally {
      clearTimeout(timeout);
      externalSignal?.removeEventListener('abort', forwardAbort);
    }
  }

  private async preparePrompt(
    userId: string,
    conversationId: string,
    input: { content?: string; attachments?: AiAttachmentDto[] },
  ) {
    const conversation = await this.getConversation(userId, conversationId);
    const trimmed = (input.content ?? '').trim();
    const attachments = this.sanitizeAttachments(input.attachments);
    if (!trimmed && attachments.length === 0) {
      throw new BadRequestException('Write a message or attach a file');
    }

    const history = this.historyFor(conversation.messages);
    const currentContent = await this.buildUserContent(trimmed, attachments);

    const updateData: { title?: string; updatedAt: Date } = { updatedAt: new Date() };
    if (conversation.messages.length === 0) {
      updateData.title = (trimmed || attachments[0]?.name || 'New chat').slice(0, 60);
    }

    // Persist the user's message first: if the provider is temporarily down the
    // message is kept and the user can retry with "Regenerate".
    const userMessage = await this.prisma.aiMessage.create({
      data: {
        aiConversationId: conversationId,
        role: 'user',
        content: trimmed || `Attached: ${attachments.map((a) => a.name).join(', ')}`,
        attachments: attachments.length ? { create: attachments } : undefined,
      },
      include: { attachments: ATTACHMENT_INCLUDE },
    });
    await this.prisma.aiConversation.update({
      where: { id: conversationId },
      data: updateData,
    });

    return { history, currentContent, userMessage };
  }

  private async persistAssistant(conversationId: string, replyText: string) {
    const assistantMessage = await this.prisma.aiMessage.create({
      data: { aiConversationId: conversationId, role: 'assistant', content: replyText },
      include: { attachments: ATTACHMENT_INCLUDE },
    });
    await this.prisma.aiConversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });
    return assistantMessage;
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    input: { content?: string; attachments?: AiAttachmentDto[] },
  ) {
    const { history, currentContent, userMessage } = await this.preparePrompt(
      userId,
      conversationId,
      input,
    );
    const replyText = await this.callModel([...history, { role: 'user', content: currentContent }]);
    const assistantMessage = await this.persistAssistant(conversationId, replyText);
    return { userMessage, assistantMessage, conversationId };
  }

  async sendMessageStream(
    userId: string,
    conversationId: string,
    input: { content?: string; attachments?: AiAttachmentDto[] },
    onToken: (token: string) => void,
    externalSignal?: AbortSignal,
  ) {
    const { history, currentContent, userMessage } = await this.preparePrompt(
      userId,
      conversationId,
      input,
    );

    let reply = '';
    for await (const token of this.streamModel(
      [...history, { role: 'user', content: currentContent }],
      externalSignal,
    )) {
      reply += token;
      onToken(token);
    }

    const replyText = reply.trim();
    if (!replyText) {
      throw new ServiceUnavailableException('AI provider returned an empty response');
    }
    const assistantMessage = await this.persistAssistant(conversationId, replyText);
    return { userMessage, assistantMessage, conversationId };
  }

  private async prepareRegeneration(userId: string, conversationId: string) {
    const conversation = await this.getConversation(userId, conversationId);
    const messages = [...conversation.messages];
    if (messages.length === 0) {
      throw new BadRequestException('There is nothing to regenerate');
    }

    const last = messages[messages.length - 1];
    // Regenerate can also recover a send that failed after saving the user message.
    if (last.role === 'assistant') {
      await this.prisma.aiMessage.delete({ where: { id: last.id } });
      messages.pop();
    }

    const lastUserIndex = messages.map((m) => m.role).lastIndexOf('user');
    if (lastUserIndex === -1) {
      throw new BadRequestException('There is no question to answer');
    }

    return this.historyFor(messages.slice(0, lastUserIndex + 1));
  }

  async regenerate(userId: string, conversationId: string) {
    const history = await this.prepareRegeneration(userId, conversationId);
    const replyText = await this.callModel(history);
    const assistantMessage = await this.persistAssistant(conversationId, replyText);
    return { assistantMessage, conversationId };
  }

  async regenerateStream(
    userId: string,
    conversationId: string,
    onToken: (token: string) => void,
    externalSignal?: AbortSignal,
  ) {
    const history = await this.prepareRegeneration(userId, conversationId);

    let reply = '';
    for await (const token of this.streamModel(history, externalSignal)) {
      reply += token;
      onToken(token);
    }

    const replyText = reply.trim();
    if (!replyText) {
      throw new ServiceUnavailableException('AI provider returned an empty response');
    }
    const assistantMessage = await this.persistAssistant(conversationId, replyText);
    return { assistantMessage, conversationId };
  }

  /** One-shot completion. Tries the configured Gemini model, then another free Gemini model, then Grok. */
  async completePrompt(system: string, user: string): Promise<string> {
    return (await this.completeWithFallback(system, user)).text;
  }

  /** Same fallback chain, plus the provider name so the CV report can say who wrote the notes. */
  async completeRecruitment(
    system: string,
    user: string,
    json = false,
  ): Promise<{ text: string; provider: string }> {
    return this.completeWithFallback(system, user, json);
  }

  private freeProviders(): { name: string; baseUrl: string; apiKey: string; model: string; timeoutMs: number }[] {
    const configured = this.providerConfig();
    const attempts: { name: string; baseUrl: string; apiKey: string; model: string; timeoutMs: number }[] = [];
    const push = (attempt: (typeof attempts)[number]) => {
      if (!attempt.apiKey || !attempt.model) return;
      if (attempts.some((item) => item.baseUrl === attempt.baseUrl && item.model === attempt.model)) return;
      attempts.push(attempt);
    };

    if (configured.apiKey) {
      const geminiBase = configured.baseUrl.includes('googleapis.com')
        ? configured.baseUrl
        : 'https://generativelanguage.googleapis.com/v1beta/openai';
      push({ name: 'Gemini', ...configured, baseUrl: geminiBase });
      push({
        name: 'Gemini',
        baseUrl: geminiBase,
        apiKey: configured.apiKey,
        model: 'gemini-2.5-flash',
        timeoutMs: configured.timeoutMs,
      });
    }

    const grokKey = (
      this.config.get<string>('GROK_API_KEY', '') ||
      this.config.get<string>('XAI_API_KEY', '')
    ).trim();
    if (grokKey) {
      push({
        name: 'Grok',
        baseUrl: (this.config.get<string>('GROK_BASE_URL', 'https://api.x.ai/v1') || 'https://api.x.ai/v1')
          .trim()
          .replace(/\/+$/, ''),
        apiKey: grokKey,
        model: this.config.get<string>('GROK_MODEL', '').trim() || 'grok-3-mini',
        timeoutMs: configured.timeoutMs,
      });
    }

    return attempts;
  }

  private async completeWithFallback(
    system: string,
    user: string,
    json = false,
  ): Promise<{ text: string; provider: string }> {
    const attempts = this.freeProviders();
    if (!attempts.length) {
      throw new ServiceUnavailableException(
        'Set AI_API_KEY to a free Gemini key, or GROK_API_KEY for Grok.',
      );
    }
    let lastError: Error | null = null;
    for (const attempt of attempts) {
      try {
        const timeoutMs = json ? Math.min(MAX_TIMEOUT_MS, Math.max(attempt.timeoutMs, 55_000)) : attempt.timeoutMs;
        const text = await this.completeOnce({ ...attempt, timeoutMs }, system, user, json);
        return { text, provider: attempt.name };
      } catch (err) {
        lastError = err instanceof Error ? err : new Error('AI request failed');
        this.logger.warn(`${attempt.name} model ${attempt.model} did not answer. Trying the next free model.`);
      }
    }
    throw lastError ?? new ServiceUnavailableException('AI is unavailable');
  }

  private async completeOnce(
    attempt: { baseUrl: string; apiKey: string; model: string; timeoutMs: number },
    system: string,
    user: string,
    json = false,
  ): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), attempt.timeoutMs);
    try {
      const payload: Record<string, unknown> = {
        model: attempt.model,
        temperature: json ? 0.1 : 0.2,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      };
      if (json) {
        payload.response_format = { type: 'json_object' };
        payload.max_tokens = 4096;
      }
      const res = await fetch(`${attempt.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${attempt.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!res.ok && json && (res.status === 400 || res.status === 422)) {
        await res.text().catch(() => '');
        clearTimeout(timeout);
        return this.completeOnce(attempt, system, user, false);
      }
      if (!res.ok) {
        const text = await res.text();
        this.logger.error(`AI provider error ${res.status}: ${this.redact(text, attempt.apiKey)}`);
        throw new ServiceUnavailableException('AI provider returned an error');
      }
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const reply = data.choices?.[0]?.message?.content?.trim();
      if (!reply) throw new ServiceUnavailableException('AI provider returned an empty response');
      return reply;
    } catch (err) {
      throw this.providerFailure(err, attempt.apiKey, attempt.timeoutMs);
    } finally {
      clearTimeout(timeout);
    }
  }
}
