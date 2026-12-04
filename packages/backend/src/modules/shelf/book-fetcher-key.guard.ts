import { timingSafeEqual } from 'crypto';

import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ERROR_CODES } from '@vault/common/constants';
import type { Request } from 'express';

import { getBookFetcherConfig } from '../../config/env';
import { VaultException } from '../../globals/exceptions';

/** Admits the book fetcher by its key; refuses everyone when none is set. */
@Injectable()
export class BookFetcherKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const { key } = getBookFetcherConfig();
    const given = Buffer.from(
      /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1] ?? '',
    );
    const expected = Buffer.from(key);

    if (
      !key ||
      given.length !== expected.length ||
      !timingSafeEqual(given, expected)
    ) {
      throw new VaultException(
        ERROR_CODES.NotAuthorized,
        HttpStatus.UNAUTHORIZED,
      );
    }

    return true;
  }
}
