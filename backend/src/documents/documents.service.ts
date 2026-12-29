import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  StreamableFile,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DocumentKind } from '@prisma/client';
import { createReadStream, promises as fs } from 'fs';
import { extname, join } from 'path';
import { Readable } from 'stream';
import { extractDocumentText } from '../common/document-text';
import { hasFileSignature } from '../common/file-signatures';
import { privateStorageDir } from '../common/paths';
import { MediaStorage } from '../common/storage/media-storage.service';
import { PrismaService } from '../prisma/prisma.service';
export const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;

const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export interface StoredUpload {
  originalname?: string;
  mimetype?: string;
  size?: number;
  path?: string;
  filename?: string;
}

@Injectable()
export class DocumentsService {
  private readonly textCache = new Map<string, { at: number; name: string; mimeType: string; text: string }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly media: MediaStorage,
  ) {}

  async latestCv(userId: string) {
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { activeCvId: true },
    });
    if (profile?.activeCvId) {
      const active = await this.prisma.document.findFirst({
        where: { id: profile.activeCvId, ownerId: userId, kind: DocumentKind.CV },
        select: { id: true, kind: true, name: true, mimeType: true, size: true, createdAt: true },
      });
      if (active) return active;
    }
    return this.prisma.document.findFirst({
      where: { ownerId: userId, kind: DocumentKind.CV },
      orderBy: { createdAt: 'desc' },
      select: { id: true, kind: true, name: true, mimeType: true, size: true, createdAt: true },
    });
  }

  async listCvs(userId: string) {
    const [items, active] = await Promise.all([
      this.prisma.document.findMany({
        where: { ownerId: userId, kind: DocumentKind.CV, applicationId: null },
        orderBy: { createdAt: 'desc' },
        select: { id: true, kind: true, name: true, mimeType: true, size: true, createdAt: true },
      }),
      this.latestCv(userId),
    ]);
    return {
      activeId: active?.id ?? null,
      items: items.map((item) => ({ ...item, active: item.id === active?.id })),
    };
  }

  async selectCv(userId: string, documentId: string) {
    const document = await this.prisma.document.findFirst({
      where: { id: documentId, ownerId: userId, kind: DocumentKind.CV },
      select: { id: true, kind: true, name: true, mimeType: true, size: true, createdAt: true },
    });
    if (!document) throw new NotFoundException('CV not found');
    await this.prisma.profile.updateMany({
      where: { userId },
      data: { activeCvId: document.id },
    });
    return { ...document, active: true };
  }

  async save(userId: string, kind: DocumentKind, file: StoredUpload) {
    await fs.mkdir(privateStorageDir(), { recursive: true });
    try {
      await this.assertFile(kind, file);
      try {
        await this.media.persistPrivate(file.path as string, file.filename as string);
      } catch {
        throw new ServiceUnavailableException('Could not store the file');
      }
      const document = await this.prisma.document.create({
        data: {
          ownerId: userId,
          kind,
          storageKey: file.filename || '',
          name: (file.originalname || 'document').slice(0, 180),
          mimeType: (file.mimetype || '').toLowerCase(),
          size: file.size || 0,
        },
        select: { id: true, kind: true, name: true, mimeType: true, size: true, createdAt: true },
      });
      if (kind === DocumentKind.CV) {
        await this.prisma.profile.updateMany({
          where: { userId },
          data: { activeCvId: document.id },
        });
      }
      return document;
    } catch (error) {
      await this.removeFromDisk(file?.filename);
      throw error;
    }
  }

  async attach(userId: string, documentId: string, applicationId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { id: true, ownerId: true, kind: true },
    });
    if (!document || document.ownerId !== userId) {
      throw new NotFoundException('Document not found');
    }
    if (document.kind === DocumentKind.CV) {
      const previous = await this.prisma.document.findMany({
        where: { applicationId, kind: DocumentKind.CV, id: { not: documentId } },
        select: { id: true, storageKey: true },
      });
      if (previous.length) {
        await this.prisma.document.deleteMany({
          where: { id: { in: previous.map((item) => item.id) } },
        });
        await Promise.all(previous.map((item) => this.removeFromDisk(item.storageKey)));
      }
    }
    return this.prisma.document.update({
      where: { id: documentId },
      data: { applicationId },
      select: { id: true, kind: true, name: true, mimeType: true, size: true, createdAt: true },
    });
  }

  async signedUrl(userId: string, documentId: string) {
    await this.assertCanRead(userId, documentId);
    const token = await this.jwt.signAsync(
      { purpose: 'document', documentId },
      { subject: userId, expiresIn: '10m' },
    );
    return {
      url: `/api/documents/access/${token}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    };
  }

  async openForUser(userId: string, documentId: string) {
    await this.assertCanRead(userId, documentId);
    return this.open(documentId);
  }

  async openByToken(token: string) {
    let payload: { purpose?: string; documentId?: string; sub?: string };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('This download link has expired');
    }
    if (payload.purpose !== 'document' || !payload.documentId || !payload.sub) {
      throw new UnauthorizedException('This download link is not valid');
    }
    await this.assertCanRead(payload.sub, payload.documentId);
    return this.open(payload.documentId);
  }

  async readText(userId: string, documentId: string) {
    await this.assertCanRead(userId, documentId);
    const cached = this.textCache.get(documentId);
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) {
      return { name: cached.name, mimeType: cached.mimeType, text: cached.text };
    }
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { storageKey: true, mimeType: true, name: true },
    });
    if (!document) throw new NotFoundException('Document not found');
    const buffer = await this.readBytes(document.storageKey);
    const extracted = {
      name: document.name,
      mimeType: document.mimeType,
      text: await extractDocumentText(buffer, document.mimeType),
    };
    this.textCache.set(documentId, { at: Date.now(), ...extracted });
    if (this.textCache.size > 80) {
      const oldest = this.textCache.keys().next().value;
      if (oldest) this.textCache.delete(oldest);
    }
    return extracted;
  }

  async deleteOwned(userId: string, documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { id: true, ownerId: true, kind: true, applicationId: true, storageKey: true },
    });
    if (!document || document.ownerId !== userId) {
      throw new NotFoundException('Document not found');
    }
    if (document.applicationId) {
      throw new BadRequestException('This CV is attached to an application and cannot be deleted.');
    }
    await this.prisma.document.delete({ where: { id: document.id } });
    this.textCache.delete(document.id);
    await this.removeFromDisk(document.storageKey);
    if (document.kind === DocumentKind.CV) {
      const profile = await this.prisma.profile.findUnique({
        where: { userId },
        select: { activeCvId: true },
      });
      if (!profile?.activeCvId || profile.activeCvId === document.id) {
        const fallback = await this.prisma.document.findFirst({
          where: { ownerId: userId, kind: DocumentKind.CV, applicationId: null },
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        });
        await this.prisma.profile.updateMany({
          where: { userId },
          data: { activeCvId: fallback?.id ?? null },
        });
      }
    }
    return { deleted: true, id: document.id };
  }

  async deleteLatestCv(userId: string) {
    const latest = await this.latestCv(userId);
    if (!latest) return { deleted: false, id: null };
    return this.deleteOwned(userId, latest.id);
  }

  private async open(documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { storageKey: true, mimeType: true, name: true },
    });
    if (!document) throw new NotFoundException('Document not found');
    const path = join(privateStorageDir(), document.storageKey);
    try {
      await fs.access(path);
      return {
        file: new StreamableFile(createReadStream(path)),
        mimeType: document.mimeType,
        name: document.name,
      };
    } catch {
      if (!this.media.enabled) throw new NotFoundException('Document not found');
    }
    try {
      const buffer = await this.media.readPrivate(document.storageKey);
      return {
        file: new StreamableFile(Readable.from(buffer)),
        mimeType: document.mimeType,
        name: document.name,
      };
    } catch {
      throw new NotFoundException('Document not found');
    }
  }

  private async readBytes(storageKey: string): Promise<Buffer> {
    try {
      const local = await fs.readFile(join(privateStorageDir(), storageKey));
      if (local.length > 0) return local;
    } catch {
      // Missing on disk. A Cloudinary copy is tried next.
    }
    if (!this.media.enabled) throw new NotFoundException('Document not found');
    try {
      return await this.media.readPrivate(storageKey);
    } catch {
      throw new NotFoundException('Document not found');
    }
  }

  private async assertCanRead(userId: string, documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        ownerId: true,
        application: { select: { applicantId: true, job: { select: { companyId: true } } } },
      },
    });
    if (!document) throw new NotFoundException('Document not found');
    const companyId = document.application?.job.companyId;
    const applicantId = document.application?.applicantId;
    if (document.ownerId === userId || applicantId === userId || companyId === userId) return;
    throw new ForbiddenException('You cannot access this document');
  }

  private async assertFile(kind: DocumentKind, file: StoredUpload) {
    if (!file?.path || !file.filename) throw new BadRequestException('Upload a file');
    const size = file.size || 0;
    if (size <= 0 || size > DOCUMENT_MAX_BYTES) {
      throw new BadRequestException('File must be 5 MB or smaller');
    }
    const extension = extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();
    const header = await fs.readFile(file.path).then((buffer) => buffer.subarray(0, 16));

    if (kind === DocumentKind.CV) {
      const pdf = extension === '.pdf' && (mime === PDF_MIME || mime === 'application/octet-stream');
      const docx =
        extension === '.docx' && (mime === DOCX_MIME || mime === 'application/octet-stream');
      if (!pdf && !docx) throw new BadRequestException('CV must be a PDF or DOCX file');
      if (pdf && !header.subarray(0, 4).equals(Buffer.from('%PDF'))) {
        throw new BadRequestException('This PDF file is not valid');
      }
      if (docx && !(header[0] === 0x50 && header[1] === 0x4b)) {
        throw new BadRequestException('This DOCX file is not valid');
      }
      return;
    }

    const allowedExt = ['.pdf', '.docx', '.png', '.jpg', '.jpeg', '.webp'];
    if (!allowedExt.includes(extension)) {
      throw new BadRequestException('Attachments must be PDF, DOCX, or an image');
    }
    if (
      (extension === '.png' || extension === '.jpg' || extension === '.jpeg' || extension === '.webp') &&
      mime &&
      !IMAGE_MIMES.has(mime) &&
      mime !== 'application/octet-stream'
    ) {
      throw new BadRequestException('This image file is not valid');
    }
    if (!hasFileSignature(header, extension)) {
      throw new BadRequestException('This file does not match its declared type');
    }
  }

  private async removeFromDisk(storageKey?: string | null) {
    if (!storageKey) return;
    try {
      await fs.unlink(join(privateStorageDir(), storageKey));
    } catch {
      // The validation error is the one the caller should see.
    }
    await this.media.discardPrivate(storageKey);
  }
}
