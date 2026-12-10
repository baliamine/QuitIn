import { createHash } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { promises as fs } from 'fs';
import { extname } from 'path';
import { redactSecrets } from '../redact';

const FETCH_LIMIT = 20 * 1024 * 1024;

function imageFormat(extension: string): string {
  const value = extension.toLowerCase().replace(/^\./, '');
  return value === 'jpeg' ? 'jpg' : value;
}

function isImageName(filename: string): boolean {
  return /\.(png|jpe?g|webp|gif)$/i.test(filename);
}

function mimeFromName(filename: string): string {
  const ext = extname(filename).toLowerCase();
  const types: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.pdf': 'application/pdf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.csv': 'text/csv',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  return types[ext] || 'application/octet-stream';
}

/**
 * Public profile and post files, plus private CVs.
 * With Cloudinary configured, bytes are stored there and the local temp file
 * is removed. Without it, callers keep the existing disk files.
 * API paths stay `/uploads/...`; this service only moves the bytes.
 */
@Injectable()
export class MediaStorage {
  private readonly logger = new Logger(MediaStorage.name);
  private configured = false;

  constructor(private readonly config: ConfigService) {
    const cloudName = this.config.get<string>('CLOUDINARY_CLOUD_NAME', '').trim();
    const apiKey = this.config.get<string>('CLOUDINARY_API_KEY', '').trim();
    const apiSecret = this.config.get<string>('CLOUDINARY_API_SECRET', '').trim();
    if (!cloudName || !apiKey || !apiSecret) return;
    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
    this.configured = true;
  }

  get enabled(): boolean {
    return this.configured;
  }

  async persistPublic(localPath: string, folder: 'avatars' | 'files', filename: string): Promise<void> {
    if (!this.configured) return;
    try {
      if (isImageName(filename)) {
        const base = filename.replace(/\.[^.]+$/, '');
        await cloudinary.uploader.upload(localPath, {
          resource_type: 'image',
          public_id: `quitin/${folder}/${base}`,
          format: imageFormat(extname(filename)),
          overwrite: true,
          unique_filename: false,
          invalidate: true,
        });
      } else {
        await cloudinary.uploader.upload(localPath, {
          resource_type: 'raw',
          public_id: `quitin/${folder}/${filename}`,
          overwrite: true,
          unique_filename: false,
          use_filename: false,
        });
      }
      await fs.unlink(localPath).catch(() => undefined);
    } catch (error) {
      await fs.unlink(localPath).catch(() => undefined);
      this.logFailure('public upload', error);
      throw new Error('Could not store the file');
    }
  }

  async persistPrivate(localPath: string, filename: string): Promise<void> {
    if (!this.configured) return;
    try {
      await cloudinary.uploader.upload(localPath, {
        resource_type: 'raw',
        type: 'authenticated',
        public_id: `quitin/private/${filename}`,
        overwrite: true,
        unique_filename: false,
        use_filename: false,
      });
      await fs.unlink(localPath).catch(() => undefined);
    } catch (error) {
      await fs.unlink(localPath).catch(() => undefined);
      this.logFailure('private upload', error);
      throw new Error('Could not store the file');
    }
  }

  async readPublic(relativePath: string): Promise<{ buffer: Buffer; mimeType: string }> {
    if (!this.configured) throw new Error('Cloudinary is not configured');
    if (!/^(avatars|files)\/[A-Za-z0-9._-]+$/.test(relativePath)) {
      throw new Error('Invalid upload path');
    }
    const slash = relativePath.indexOf('/');
    const folder = relativePath.slice(0, slash);
    const filename = relativePath.slice(slash + 1);
    const url = isImageName(filename)
      ? cloudinary.url(`quitin/${folder}/${filename.replace(/\.[^.]+$/, '')}`, {
          resource_type: 'image',
          format: imageFormat(extname(filename)),
          secure: true,
        })
      : cloudinary.url(`quitin/${folder}/${filename}`, { resource_type: 'raw', secure: true });
    return { buffer: await this.fetchBytes(url), mimeType: mimeFromName(filename) };
  }

  async readPrivate(filename: string): Promise<Buffer> {
    if (!this.configured) throw new Error('Cloudinary is not configured');
    if (!/^[A-Za-z0-9._-]+$/.test(filename)) throw new Error('Invalid document name');
    const extension = extname(filename).replace(/^\./, '').toLowerCase() || 'bin';
    const stem = filename.replace(/\.[^.]+$/, '') || filename;
    const expiresAt = Math.floor(Date.now() / 1000) + 120;
    const urls = [
      this.privateDownloadUrl(`quitin/private/${stem}`, extension, expiresAt),
      this.privateDownloadUrl(`quitin/private/${filename}`, extension, expiresAt),
      cloudinary.url(`quitin/private/${filename}`, {
        resource_type: 'raw',
        type: 'authenticated',
        sign_url: true,
        secure: true,
        expires_at: expiresAt,
      }),
    ];
    const failures: string[] = [];
    for (const url of urls) {
      try {
        const buffer = await this.fetchBytes(url);
        if (this.looksLikeStoredFile(buffer)) return buffer;
        failures.push('storage returned an error page');
      } catch (error) {
        failures.push(error instanceof Error ? error.message : 'download failed');
      }
    }
    this.logger.error(`Cloudinary private read failed: ${failures.join('; ')}`);
    throw new Error('Could not read the stored file');
  }

  /** Authenticated raw files are downloaded through the signed API, not the public CDN. */
  private privateDownloadUrl(publicId: string, format: string, expiresAt: number): string {
    const cloudName = this.config.get<string>('CLOUDINARY_CLOUD_NAME', '').trim();
    const apiKey = this.config.get<string>('CLOUDINARY_API_KEY', '').trim();
    const apiSecret = this.config.get<string>('CLOUDINARY_API_SECRET', '').trim();
    const timestamp = Math.floor(Date.now() / 1000);
    const params: Record<string, string | number> = {
      expires_at: expiresAt,
      format,
      public_id: publicId,
      timestamp,
      type: 'authenticated',
    };
    const toSign = Object.keys(params)
      .sort()
      .map((key) => `${key}=${params[key]}`)
      .join('&');
    const signature = createHash('sha1').update(toSign + apiSecret).digest('hex');
    const query = new URLSearchParams({
      api_key: apiKey,
      expires_at: String(expiresAt),
      format,
      public_id: publicId,
      signature,
      timestamp: String(timestamp),
      type: 'authenticated',
    });
    return `https://api.cloudinary.com/v1_1/${cloudName}/raw/download?${query}`;
  }

  private looksLikeStoredFile(buffer: Buffer): boolean {
    if (buffer.length < 8) return false;
    const head = buffer.subarray(0, 24).toString('utf8').trimStart().toLowerCase();
    return !head.startsWith('{') && !head.startsWith('<');
  }

  async discardPrivate(filename?: string | null): Promise<void> {
    if (!this.configured || !filename || !/^[A-Za-z0-9._-]+$/.test(filename)) return;
    try {
      await cloudinary.uploader.destroy(`quitin/private/${filename}`, {
        resource_type: 'raw',
        type: 'authenticated',
        invalidate: true,
      });
    } catch (error) {
      this.logFailure('private delete', error);
    }
  }

  private async fetchBytes(url: string): Promise<Buffer> {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Storage responded ${response.status}`);
    const length = Number(response.headers.get('content-length') || 0);
    if (length > FETCH_LIMIT) throw new Error('Stored file is too large');
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > FETCH_LIMIT) throw new Error('Stored file is too large');
    return buffer;
  }

  private logFailure(action: string, error: unknown): void {
    const message = error instanceof Error ? error.message : 'unknown storage error';
    this.logger.error(`Cloudinary ${action} failed: ${redactSecrets(message)}`);
  }
}
