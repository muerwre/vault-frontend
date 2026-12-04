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
import { ERROR_CODES, type BookFetcherType } from '@vault/common/constants';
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

import { isFetcherType } from './fetchers';
import { ShelfFetchersService } from './shelf-fetchers.service';

const typeOf = (raw: string): BookFetcherType => {
  if (!isFetcherType(raw)) {
    throw new VaultException(ERROR_CODES.EmptyRequest, HttpStatus.NOT_FOUND);
  }

  return raw;
};

/** The catalogs the shelf searches. Anyone but an admin gets a 404. */
@Controller('admin/book-fetchers')
@UseGuards(MembersOnlyGuard, WithUserGuard, AdminOnlyGuard)
export class ShelfAdminController {
  constructor(private readonly fetchers: ShelfFetchersService) {}

  @Get()
  async list(): Promise<{ fetchers: IBookFetcher[] }> {
    return { fetchers: await this.fetchers.list() };
  }

  @Patch(':type')
  async patch(
    @Param('type') type: string,
    @Body() body: IBookFetcherPatch,
  ): Promise<{ fetcher: IBookFetcher }> {
    return { fetcher: await this.fetchers.patch(typeOf(type), body ?? {}) };
  }

  @Post(':type/test')
  async test(@Param('type') type: string): Promise<IBookFetcherTestResult> {
    return this.fetchers.test(typeOf(type));
  }
}
