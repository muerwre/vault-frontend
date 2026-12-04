import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ERROR_CODES,
  isBookFetcherType,
  type BookFetcherType,
} from '@vault/common/constants';
import type {
  IBookFetcher,
  IBookFetcherPatch,
  IBookFetcherTestResult,
} from '@vault/common/types';

import { VaultException } from '../../globals/exceptions';
import {
  AdminOnlyGuard,
  MembersOnlyGuard,
  WithUserGuard,
} from '../auth/auth.guards';

import { BookFetcherClient } from './book-fetcher.client';

const typeOf = (raw: string): BookFetcherType => {
  if (!isBookFetcherType(raw)) {
    throw new VaultException(ERROR_CODES.EmptyRequest, HttpStatus.NOT_FOUND);
  }

  return raw;
};

/**
 * The catalogs the shelf searches. The book fetcher keeps them; this only
 * passes an admin's requests on. Anyone but an admin gets a 404.
 */
@Controller('admin/book-fetchers')
@UseGuards(MembersOnlyGuard, WithUserGuard, AdminOnlyGuard)
export class ShelfAdminController {
  constructor(private readonly fetcher: BookFetcherClient) {}

  @Get()
  async list(): Promise<{ fetchers: IBookFetcher[] }> {
    return { fetchers: await this.fetcher.fetchers() };
  }

  @Patch(':type')
  async patch(
    @Param('type') type: string,
    @Body() body: IBookFetcherPatch,
  ): Promise<{ fetcher: IBookFetcher }> {
    return {
      fetcher: await this.fetcher.patchFetcher(typeOf(type), body ?? {}),
    };
  }

  @Post(':type/test')
  async test(@Param('type') type: string): Promise<IBookFetcherTestResult> {
    return this.fetcher.testFetcher(typeOf(type));
  }
}
