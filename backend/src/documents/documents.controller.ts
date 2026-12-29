import { Controller, Delete, Get, Param, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DocumentKind } from '@prisma/client';
import { randomUUID } from 'crypto';
import { existsSync, mkdirSync } from 'fs';
import { diskStorage } from 'multer';
import { extname } from 'path';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { privateStorageDir } from '../common/paths';
import { DOCUMENT_MAX_BYTES, DocumentsService, StoredUpload } from './documents.service';

function storage() {
  return diskStorage({
    destination: (_req, _file, cb) => {
      const dir = privateStorageDir();
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const extension = extname(file.originalname || '').toLowerCase();
      cb(null, `${randomUUID()}${extension}`);
    },
  });
}

@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get('cv/latest')
  latestCv(@CurrentUser('id') userId: string) {
    return this.documents.latestCv(userId);
  }

  @Get('cv')
  listCvs(@CurrentUser('id') userId: string) {
    return this.documents.listCvs(userId);
  }

  @Post('cv/:id/select')
  selectCv(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.documents.selectCv(userId, id);
  }

  @Post('cv')
  @UseInterceptors(
    FileInterceptor('file', { storage: storage(), limits: { fileSize: DOCUMENT_MAX_BYTES } }),
  )
  uploadCv(@CurrentUser('id') userId: string, @UploadedFile() file: StoredUpload) {
    return this.documents.save(userId, DocumentKind.CV, file);
  }

  @Delete('cv')
  deleteLatestCv(@CurrentUser('id') userId: string) {
    return this.documents.deleteLatestCv(userId);
  }

  @Post('attachment')
  @UseInterceptors(
    FileInterceptor('file', { storage: storage(), limits: { fileSize: DOCUMENT_MAX_BYTES } }),
  )
  uploadAttachment(@CurrentUser('id') userId: string, @UploadedFile() file: StoredUpload) {
    return this.documents.save(userId, DocumentKind.ATTACHMENT, file);
  }

  @Public()
  @Get('access/:token')
  async access(
    @Param('token') token: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const opened = await this.documents.openByToken(token);
    res.setHeader('Content-Type', opened.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(opened.name)}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return opened.file;
  }

  @Get(':id/signed-url')
  signedUrl(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.documents.signedUrl(userId, id);
  }

  @Delete(':id')
  deleteDocument(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.documents.deleteOwned(userId, id);
  }

  @Get(':id/file')
  async file(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const opened = await this.documents.openForUser(userId, id);
    res.setHeader('Content-Type', opened.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(opened.name)}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return opened.file;
  }
}
