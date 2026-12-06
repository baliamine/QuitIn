import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  StreamableFile,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DocumentKind } from '@prisma/client';
import { createReadStream, promises as fs } from 'fs';
import { extname, join } from 'path';
import { extractDocumentText } from '../common/document-text';
import { PrismaService } from '../prisma/prisma.service';

const PRIVATE_DIR = join(process.cwd(), 'storage', 'private');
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async save(userId: string, kind: DocumentKind, file: StoredUpload) {
    await fs.mkdir(PRIVATE_DIR, { recursive: true });
    try {
      await this.assertFile(kind, file);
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
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { storageKey: true, mimeType: true, name: true },
    });
    if (!document) throw new NotFoundException('Document not found');
    const buffer = await fs.readFile(join(PRIVATE_DIR, document.storageKey));
    return {
      name: document.name,
      mimeType: document.mimeType,
      text: await extractDocumentText(buffer, document.mimeType),
    };
  }

  private async open(documentId: string) {
    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: { storageKey: true, mimeType: true, name: true },
    });
    if (!document) throw new NotFoundException('Document not found');
    const path = join(PRIVATE_DIR, document.storageKey);
    try {
      await fs.access(path);
    } catch {
      throw new NotFoundException('Document not found');
    }
    return {
      file: new StreamableFile(createReadStream(path)),
      mimeType: document.mimeType,
      name: document.name,
    };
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
    const header = await fs.readFile(file.path).then((buffer) => buffer.subarray(0, 8));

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
  }

  private async removeFromDisk(storageKey?: string | null) {
    if (!storageKey) return;
    try {
      await fs.unlink(join(PRIVATE_DIR, storageKey));
    } catch {
      // The validation error is the one the caller should see.
    }
  }
}
