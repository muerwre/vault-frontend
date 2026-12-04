import { timingSafeEqual } from 'crypto';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'http';

import { isBookFetcherType } from '@vault/common/constants';
import type {
  BookFetcherDownloadRequest,
  BookFetcherHealth,
  BookFetcherSearchRequest,
  IBookFetcherPatch,
} from '@vault/common/types';

import type { Catalogs } from './catalogs';
import type { DownloadQueue } from './downloads';
import { BusyError } from './limiter';
import { describeError, log } from './log';
import {
  InvalidSettingsError,
  toWireFetcher,
  type FetcherStore,
} from './store';

const MAX_BODY_BYTES = 1024 * 1024;

class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ServerOptions {
  key: string;
  store: FetcherStore;
  catalogs: Catalogs;
  queue: DownloadQueue;
}

const send = (response: ServerResponse, status: number, body?: unknown) => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(body === undefined ? '' : JSON.stringify(body));
};

const readJson = async <T>(request: IncomingMessage): Promise<T> => {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of request) {
    total += (chunk as Buffer).length;

    if (total > MAX_BODY_BYTES) {
      throw new HttpError(413, 'body too large');
    }

    chunks.push(chunk as Buffer);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as T;
  } catch {
    throw new HttpError(400, 'body is not json');
  }
};

const authorized = (header: string | undefined, key: string): boolean => {
  const given = Buffer.from(/^Bearer (.+)$/.exec(header ?? '')?.[1] ?? '');
  const expected = Buffer.from(key);

  return given.length === expected.length && timingSafeEqual(given, expected);
};

const FETCHER_ROUTE = /^\/fetchers\/([\w-]+)(\/test)?$/;

/**
 * The service's API, for the backend alone, each route behind the key:
 * `GET /health`, `POST /search`, `POST /downloads`, and the catalogs'
 * administration under `/fetchers`.
 */
export const createBookFetcherServer = ({
  key,
  store,
  catalogs,
  queue,
}: ServerOptions): Server =>
  createServer(async (request, response) => {
    const path = (request.url ?? '').split('?')[0];
    const route = `${request.method} ${path}`;

    try {
      if (!authorized(request.headers.authorization, key)) {
        throw new HttpError(401, 'unauthorized');
      }

      if (route === 'GET /health') {
        const health: BookFetcherHealth = {
          ok: true,
          available: catalogs.available,
          downloads: queue.size,
        };

        return send(response, 200, health);
      }

      if (route === 'POST /search') {
        const body = await readJson<BookFetcherSearchRequest>(request);
        const query = String(body.query ?? '').trim();

        if (!query) {
          throw new HttpError(400, 'query is empty');
        }

        return send(response, 200, {
          results: await catalogs.search(query, Number(body.limit) || 30),
        });
      }

      if (route === 'POST /downloads') {
        const body = await readJson<BookFetcherDownloadRequest>(request);

        if (
          !Number.isInteger(body.request_id) ||
          !isBookFetcherType(body.fetcher) ||
          !body.release?.address
        ) {
          throw new HttpError(400, 'request id, catalog or release is missing');
        }

        return send(response, 202, { accepted: queue.enqueue(body) });
      }

      if (route === 'GET /fetchers') {
        return send(response, 200, {
          fetchers: store.list().map(toWireFetcher),
        });
      }

      const match = FETCHER_ROUTE.exec(path);
      const type = match?.[1];

      const fetcher = isBookFetcherType(type) ? store.get(type) : undefined;

      if (match && type && fetcher) {
        if (request.method === 'PATCH' && !match[2]) {
          const patch = await readJson<IBookFetcherPatch>(request);

          return send(response, 200, {
            fetcher: toWireFetcher(await store.update(fetcher.type, patch)),
          });
        }

        if (request.method === 'POST' && match[2]) {
          return send(response, 200, await catalogs.test(fetcher));
        }
      }

      throw new HttpError(404, `no route ${route}`);
    } catch (error) {
      const status =
        error instanceof HttpError
          ? error.status
          : error instanceof InvalidSettingsError
            ? 400
            : error instanceof BusyError
              ? 429
              : 500;

      if (status === 500) {
        log.error(`${route}: ${describeError(error)}`);
      }

      return send(response, status, { error: describeError(error) });
    }
  });
