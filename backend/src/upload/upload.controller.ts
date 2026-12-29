import {
  BadRequestException,
  Controller,
  Post,
  ServiceUnavailableException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { existsSync, mkdirSync, readFile, unlink } from 'fs';
import { promisify } from 'util';
import { randomUUID } from 'crypto';
import { uploadsDir } from '../common/paths';
import { MediaStorage } from '../common/storage/media-storage.service';
import { hasFileSignature } from '../common/file-signatures';

// Profile picture uses a strict image policy.
const PROFILE_IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp'];
const PROFILE_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);
const PROFILE_IMAGE_MAX = 5 * 1024 * 1024; // 5 MB

// Other features keep their existing image policy.
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
const DOCUMENT_EXT = [
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
  '.md',
  '.csv',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
];

const IMAGE_MAX = 10 * 1024 * 1024; // 10 MB
const FILE_MAX = 20 * 1024 * 1024; // 20 MB

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const readFileAsync = promisify(readFile);
const unlinkAsync = promisify(unlink);

function ensureDir(dir: string) {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

interface UploadedImageFile {
  originalname?: string;
  mimetype?: string;
  size?: number;
  path?: string;
  filename?: string;
}

function profileImageMetadataError(
  file: Pick<UploadedImageFile, 'originalname' | 'mimetype'>,
  allowedExtensions: string[],
  message: string,
): string | null {
  const extension = extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  if (!allowedExtensions.includes(extension)) return message;
  if (!PROFILE_IMAGE_MIMES.has(mime)) return message;
  return null;
}

function hasImageSignature(header: Buffer, extension: string): boolean {
  if (extension === '.png') {
    return header.length >= 8 && header.subarray(0, 8).equals(PNG_SIGNATURE);
  }
  if (extension === '.jpg' || extension === '.jpeg') {
    return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  }
  if (extension === '.webp') {
    return (
      header.length >= 12 &&
      header.toString('ascii', 0, 4) === 'RIFF' &&
      header.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

async function removeFile(path?: string) {
  if (!path) return;
  try {
    await unlinkAsync(path);
  } catch {
    // Best-effort cleanup; never hide the original validation error.
  }
}

/**
 * Validate bytes actually written by Multer, not just browser-supplied MIME type.
 * Also reject empty/truncated/invalid images and remove rejected files.
 */
async function validateStoredProfileImage(
  file: Required<Pick<UploadedImageFile, 'originalname' | 'mimetype' | 'size' | 'path'>>,
  allowedExtensions: string[],
  message: string,
) {
  const extension = extname(file.originalname || '').toLowerCase();
  const metadataError = profileImageMetadataError(file, allowedExtensions, message);
  if (metadataError || !file.size || file.size > PROFILE_IMAGE_MAX) {
    await removeFile(file.path);
    throw new BadRequestException(
      metadataError ?? `${message}. Maximum file size is 5 MB`,
    );
  }

  try {
    const header = await readFileAsync(file.path, { flag: 'r' }).then((buffer) =>
      buffer.subarray(0, 16),
    );
    if (!hasImageSignature(header, extension)) throw new Error('Invalid image signature');
  } catch {
    await removeFile(file.path);
    throw new BadRequestException(message);
  }
}

@Controller('upload')
export class UploadController {
  constructor(private readonly media: MediaStorage) {}

  @Post('avatar')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const dir = uploadsDir('avatars');
          ensureDir(dir);
          cb(null, dir);
        },
        filename: (_req, file, cb) => {
          const ext = extname(file.originalname || '').toLowerCase();
          cb(null, `${randomUUID()}${ext}`);
        },
      }),
      limits: { fileSize: PROFILE_IMAGE_MAX },
      fileFilter: (_req, file, cb) => {
        const message = 'Profile picture must be JPG, JPEG, PNG or WEBP and at most 5 MB';
        const error = profileImageMetadataError(file, PROFILE_IMAGE_EXT, message);
        if (error) {
          cb(new BadRequestException(error), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadAvatar(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file uploaded');
    await validateStoredProfileImage(
      file,
      PROFILE_IMAGE_EXT,
      'Profile picture must be JPG, JPEG, PNG or WEBP and at most 5 MB',
    );
    await this.keep(file.path, 'avatars', file.filename);
    return { url: `/uploads/avatars/${file.filename}` };
  }

  /**
   * General-purpose attachment upload used by posts, messages and the AI
   * assistant. Images and common documents are accepted, with a hard size cap.
   */
  @Post('file')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const dir = uploadsDir('files');
          ensureDir(dir);
          cb(null, dir);
        },
        filename: (_req, file, cb) => {
          const ext = extname(file.originalname || '').toLowerCase();
          cb(null, `${randomUUID()}${ext}`);
        },
      }),
      limits: { fileSize: FILE_MAX },
      fileFilter: (_req, file, cb) => {
        const ext = extname(file.originalname || '').toLowerCase();
        const isImage = IMAGE_EXT.includes(ext) && file.mimetype.startsWith('image/');
        const isDocument = DOCUMENT_EXT.includes(ext);
        if (!isImage && !isDocument) {
          cb(
            new BadRequestException(
              'Unsupported file type. Allowed: images (png, jpg, jpeg, webp, gif) and documents (pdf, doc, docx, txt, md, csv, ppt, pptx, xls, xlsx).',
            ),
            false,
          );
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadFile(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }

    const ext = extname(file.originalname || '').toLowerCase();
    const isImage = IMAGE_EXT.includes(ext) && file.mimetype.startsWith('image/');

    if (isImage && file.size > IMAGE_MAX) {
      await removeFile(file.path);
      throw new BadRequestException('Images must be 10 MB or smaller');
    }

    try {
      const header = await readFileAsync(file.path).then((buffer) => buffer.subarray(0, 16));
      if (!hasFileSignature(header, ext)) {
        throw new Error('Invalid file signature');
      }
    } catch {
      await removeFile(file.path);
      throw new BadRequestException('This file does not match its declared type');
    }

    await this.keep(file.path, 'files', file.filename);
    return {
      url: `/uploads/files/${file.filename}`,
      name: file.originalname,
      mimeType: file.mimetype || 'application/octet-stream',
      size: file.size,
      type: isImage ? 'IMAGE' : 'DOCUMENT',
    };
  }

  private async keep(localPath: string | undefined, folder: 'avatars' | 'files', filename: string | undefined) {
    if (!localPath || !filename) throw new BadRequestException('No file uploaded');
    try {
      await this.media.persistPublic(localPath, folder, filename);
    } catch {
      throw new ServiceUnavailableException('Could not store the file');
    }
  }
}
