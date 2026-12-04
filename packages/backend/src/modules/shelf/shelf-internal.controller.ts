import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  BOOK_FETCHER_HEADERS,
  ERROR_CODES,
  SHELF_DOWNLOAD_MAX_BYTES,
} from '@vault/common/constants';
import type { BookFetcherStatus } from '@vault/common/types';
import type { Request } from 'express';

import { VaultException } from '../../globals/exceptions';

import { BookFetcherKeyGuard } from './book-fetcher-key.guard';
import { ShelfRequestsService } from './shelf-requests.service';

/** A little over the cap, so a too-big file is reported rather than cut off. */
const MAX_BODY_BYTES = SHELF_DOWNLOAD_MAX_BYTES + 1024 * 1024;

const readBody = async (request: Request): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of request) {
    total += (chunk as Buffer).length;

    if (total > MAX_BODY_BYTES) {
      throw new VaultException(
        ERROR_CODES.FilesIsTooBig,
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }

    chunks.push(chunk as Buffer);
  }

  return Buffer.concat(chunks);
};

/** The book fetcher's reports on downloads it was handed. */
@Controller('internal/shelf')
@UseGuards(BookFetcherKeyGuard)
export class ShelfInternalController {
  constructor(private readonly requests: ShelfRequestsService) {}

  @Post('requests/:id/status')
  @HttpCode(HttpStatus.NO_CONTENT)
  async status(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: BookFetcherStatus,
  ): Promise<void> {
    if (
      (body?.status !== 'downloading' && body?.status !== 'failed') ||
      typeof body.release !== 'string'
    ) {
      throw new VaultException(ERROR_CODES.IncorrectData);
    }

    await this.requests.onStatus(id, body);
  }

  /** The raw file as the body, its SHA-256 and name in headers. */
  @Put('requests/:id/file')
  @HttpCode(HttpStatus.NO_CONTENT)
  async file(
    @Param('id', ParseIntPipe) id: number,
    @Req() request: Request,
  ): Promise<void> {
    let fileName = 'book';

    try {
      fileName = decodeURIComponent(
        request.header(BOOK_FETCHER_HEADERS.FILE_NAME) ?? 'book',
      );
    } catch {
      // A name that does not decode is no reason to lose the book.
    }

    let release = '';

    try {
      release = decodeURIComponent(
        request.header(BOOK_FETCHER_HEADERS.RELEASE) ?? '',
      );
    } catch {
      // Names no release, so it matches none.
    }

    await this.requests.onFile(id, await readBody(request), {
      fileName,
      sha256: request.header(BOOK_FETCHER_HEADERS.SHA256),
      release,
    });
  }
}
