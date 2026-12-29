import { ValidationPipe, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { existsSync } from 'fs';
import { join, resolve, sep } from 'path';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { AuthService } from './auth/auth.service';
import { uploadsDir } from './common/paths';
import { browserOrigins } from './common/origins';
import { MediaStorage } from './common/storage/media-storage.service';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  const config = app.get(ConfigService);
  const port = config.get<number>('PORT', 4000);
  const media = app.get(MediaStorage);
  const auth = app.get(AuthService);
  const cookieName = config.get<string>('COOKIE_NAME', 'quitin_token');
  const nodeEnv = config.get<string>('NODE_ENV', 'development');

  if (nodeEnv === 'production') app.set('trust proxy', 1);
  app.use(cookieParser());
  app.setGlobalPrefix('api');

  // Same /uploads paths as before. Local files are served directly; when
  // Cloudinary is configured, files that are not on disk are streamed from it.
  app.use('/uploads', async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const relative = decodeURIComponent(req.path).replace(/^\/+/, '');
    if (!/^(avatars|files)\/[A-Za-z0-9._-]+$/.test(relative)) {
      res.status(404).end();
      return;
    }
    const root = resolve(uploadsDir());
    const local = resolve(join(root, relative));
    if (!local.startsWith(root + sep)) {
      res.status(404).end();
      return;
    }
    // Post, message, and assistant attachments live under /uploads/files.
    // Those URLs must not be readable without a valid session cookie.
    if (relative.startsWith('files/')) {
      const token = req.cookies?.[cookieName];
      const payload = typeof token === 'string' ? await auth.verifyToken(token) : null;
      if (!payload?.sub || payload.purpose) {
        res.status(401).end();
        return;
      }
      res.setHeader('Cache-Control', 'private, max-age=3600');
    } else {
      // Avatar names are random UUIDs, so a replaced picture is a new URL.
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
    if (existsSync(local)) {
      res.sendFile(local);
      return;
    }
    if (!media.enabled) {
      res.status(404).end();
      return;
    }
    try {
      const file = await media.readPublic(relative);
      res.setHeader('Content-Type', file.mimeType);
      res.send(file.buffer);
    } catch {
      res.status(404).end();
    }
  });

  app.enableCors({
    origin: browserOrigins(),
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  await app.listen(port, '0.0.0.0');
  Logger.log(`QUITIN API listening on port ${port}`, 'Bootstrap');
}

bootstrap();
