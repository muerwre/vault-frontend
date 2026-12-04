import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ERROR_CODES,
  SHELF_SCOPES,
  SHELF_SEARCH_MIN_LENGTH,
} from '@vault/common/constants';
import type {
  IBookRequest,
  IBookSearchResult,
  IShelfBook,
  IShelfBookList,
  IShelfBookPatch,
} from '@vault/common/types';

import { getJwtSecret } from '../../config/env';
import type { User } from '../../entities/user.entity';
import { VaultException } from '../../globals/exceptions';
import {
  MembersOnlyGuard,
  Uid,
  WithUser,
  WithUserGuard,
} from '../auth/auth.guards';

import {
  SHELF_DEFAULT_LIMIT,
  SHELF_MAX_LIMIT,
  ShelfBooksService,
} from './shelf-books.service';
import { ShelfFetchersService } from './shelf-fetchers.service';
import { ShelfRequestsService } from './shelf-requests.service';

const toInt = (
  raw: string | undefined,
  fallback: number,
  max: number,
): number => {
  const value = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(value) && value >= 0 ? Math.min(value, max) : fallback;
};

/** The shelf: members' books, and requests to download more. */
@Controller('shelf')
@UseGuards(MembersOnlyGuard, WithUserGuard)
export class ShelfController {
  /** One search at a time per user: each fans out to every catalog. */
  private readonly searching = new Set<number>();

  constructor(
    private readonly books: ShelfBooksService,
    private readonly fetchers: ShelfFetchersService,
    private readonly requests: ShelfRequestsService,
  ) {}

  @Get('books')
  async listBooks(
    @Uid() uid: number,
    @Query('scope') scope?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ): Promise<IShelfBookList> {
    return this.books.list(
      scope === SHELF_SCOPES.SHARED ? SHELF_SCOPES.SHARED : SHELF_SCOPES.MINE,
      uid,
      toInt(limit, SHELF_DEFAULT_LIMIT, SHELF_MAX_LIMIT) || SHELF_DEFAULT_LIMIT,
      toInt(offset, 0, Number.MAX_SAFE_INTEGER),
    );
  }

  @Post('books')
  async createBook(
    @WithUser() user: User,
    @Body() body: { file_id?: unknown; is_public?: unknown },
  ): Promise<{ book: IShelfBook }> {
    const fileId = Number(body?.file_id);

    if (!Number.isInteger(fileId) || fileId <= 0) {
      throw new VaultException(ERROR_CODES.IncorrectData);
    }

    return {
      book: await this.books.create(user, fileId, body?.is_public === true),
    };
  }

  @Get('books/:id')
  async getBook(
    @Param('id', ParseIntPipe) id: number,
    @Uid() uid: number,
  ): Promise<{ book: IShelfBook }> {
    return { book: await this.books.getVisible(id, uid) };
  }

  @Patch('books/:id')
  async patchBook(
    @Param('id', ParseIntPipe) id: number,
    @WithUser() user: User,
    @Body() body: IShelfBookPatch,
  ): Promise<{ book: IShelfBook }> {
    return { book: await this.books.patch(id, user, body ?? {}) };
  }

  @Delete('books/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeBook(
    @Param('id', ParseIntPipe) id: number,
    @WithUser() user: User,
  ): Promise<void> {
    await this.books.remove(id, user);
  }

  @Get('genres')
  async genres(
    @Query('search') search?: string,
    @Query('exclude') exclude?: string | string[],
  ): Promise<{ genres: string[] }> {
    const excluded = (Array.isArray(exclude) ? exclude : [exclude ?? ''])
      .flatMap((it) => it.split(','))
      .filter(Boolean);

    return {
      genres: await this.books.suggestGenres(
        (search ?? '').slice(0, 64),
        excluded,
      ),
    };
  }

  @Get('search')
  async search(
    @Uid() uid: number,
    @Query('q') raw?: string,
  ): Promise<IBookSearchResult> {
    const query = (raw ?? '').trim().slice(0, 255);

    if (query.length < SHELF_SEARCH_MIN_LENGTH) {
      throw new VaultException(ERROR_CODES.IncorrectData);
    }

    if (this.searching.has(uid)) {
      throw new VaultException(
        ERROR_CODES.TooManyRequests,
        HttpStatus.TOO_MANY_REQUESTS,
        'Дождитесь предыдущего поиска',
      );
    }

    this.searching.add(uid);

    try {
      return await this.fetchers.search(query, uid, getJwtSecret());
    } finally {
      this.searching.delete(uid);
    }
  }

  @Get('requests')
  async listRequests(
    @Uid() uid: number,
  ): Promise<{ requests: IBookRequest[] }> {
    return { requests: await this.requests.list(uid) };
  }

  @Post('requests')
  async createRequest(
    @Uid() uid: number,
    @Body() body: { query?: unknown; token?: unknown },
  ): Promise<{ request: IBookRequest }> {
    return {
      request: await this.requests.create(uid, body?.query, body?.token),
    };
  }

  @Patch('requests/:id')
  async changeSource(
    @Uid() uid: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { token?: unknown },
  ): Promise<{ request: IBookRequest }> {
    return { request: await this.requests.changeSource(uid, id, body?.token) };
  }

  @Delete('requests/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeRequest(
    @Uid() uid: number,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    await this.requests.remove(uid, id);
  }
}
