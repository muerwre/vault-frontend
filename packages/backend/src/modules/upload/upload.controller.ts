import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { ERROR_CODES } from '@vault/common/constants';
import type { Response } from 'express';

import { getUploadsConfig } from '../../config/env';
import { User } from '../../entities/user.entity';
import { VaultException } from '../../globals/exceptions';
import type { WireShallowFile } from '../../wire/serialize';
import {
  AuthRequiredGuard,
  WithUser,
  WithUserGuard,
} from '../auth/auth.guards';

import {
  isUploadAllowedForType,
  isUploadTargetAllowed,
  isUploadTypeAllowed,
} from './upload.paths';
import { UploadService } from './upload.service';
import { toUtf8mb3 } from './utf8mb3';

/** The multipart field is named `file`. */
const FIELD = 'file';

/**
 * Multer buffers the whole body in memory, so the limit has to be given to it
 * rather than checked afterwards — without it any request can exhaust the
 * process. The handler still checks the size, which is what turns a refusal
 * into `File_Is_Too_Big` instead of multer's own error.
 */
export const multerOptions = (): MulterOptions => ({
  limits: { fileSize: getUploadsConfig().maxSizeMb * 1024 * 1024 },
  // Browsers send file names as UTF-8; read as latin1, Cyrillic ones turn to mojibake.
  defParamCharset: 'utf8',
});

/**
 * Aborts when the client hangs up before it is answered. While the body is
 * still arriving multer drops the upload itself; this covers the processing
 * after that.
 */
export const disconnectSignal = (
  response: Pick<Response, 'once' | 'destroyed' | 'writableFinished'>,
): AbortSignal => {
  const controller = new AbortController();

  if (response.destroyed) {
    controller.abort();
  }

  response.once('close', () => {
    if (!response.writableFinished) {
      controller.abort();
    }
  });

  return controller.signal;
};

@Controller('upload')
export class UploadController {
  constructor(private readonly uploads: UploadService) {}

  /**
   * Answers **201** with the shallow file shape.
   *
   * The size limit is enforced here rather than by multer so the refusal carries
   * the `File_Is_Too_Big` code instead of a generic 413.
   */
  @Post(':target/:type')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(AuthRequiredGuard, WithUserGuard)
  @UseInterceptors(FileInterceptor(FIELD, multerOptions()))
  async upload(
    @Param('target') target: string,
    @Param('type') type: string,
    @WithUser() user: User,
    @Res({ passthrough: true }) response: Response,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<WireShallowFile> {
    if (!isUploadTargetAllowed(target) || !isUploadTypeAllowed(type)) {
      throw new VaultException(
        ERROR_CODES.IncorrectData,
        HttpStatus.BAD_REQUEST,
      );
    }

    if (!file || !file.buffer?.length) {
      throw new VaultException(
        ERROR_CODES.FilesRequired,
        HttpStatus.BAD_REQUEST,
      );
    }

    if (file.size > this.uploads.maxSizeBytes) {
      throw new VaultException(
        ERROR_CODES.FilesIsTooBig,
        HttpStatus.BAD_REQUEST,
      );
    }

    if (!isUploadAllowedForType(type, file.mimetype, file.originalname)) {
      throw new VaultException(
        ERROR_CODES.UnknownFileType,
        HttpStatus.BAD_REQUEST,
      );
    }

    return this.uploads.store(
      file.buffer,
      toUtf8mb3(file.originalname),
      file.mimetype,
      type,
      target,
      user,
      disconnectSignal(response),
    );
  }
}
