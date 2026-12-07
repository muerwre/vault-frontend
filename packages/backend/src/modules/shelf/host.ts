import { parseProxyUrl } from '@vault/common/utils';
import { fetch as undiciFetch, type Dispatcher } from 'undici';

import { proxyDispatcher } from '../../globals/proxy';

import { FetcherFailure, type FetcherHost } from './fetchers';
import { asFailure, USER_AGENT } from './fetchers/markup';

const dispatchers = new Map<string, Dispatcher>();

/** Dispatchers are pooled per proxy url; an unusable url throws. */
const dispatcherFor = (proxyUrl: string): Dispatcher | undefined => {
  const trimmed = proxyUrl.trim();

  if (!trimmed) {
    return undefined;
  }

  let dispatcher = dispatchers.get(trimmed);

  if (!dispatcher) {
    const proxy = parseProxyUrl(trimmed, 'proxy url');

    dispatcher = proxy ? proxyDispatcher(proxy) : undefined;

    if (dispatcher) {
      dispatchers.set(trimmed, dispatcher);
    }
  }

  return dispatcher;
};

export interface HostOptions {
  proxyUrl: string;
  /** Per request. */
  timeoutMs: number;
  signal?: AbortSignal;
}

/** Network access for a catalog: its proxy, a per-request timeout, and http(s) only. */
export const createHost = ({
  proxyUrl,
  timeoutMs,
  signal,
}: HostOptions): FetcherHost => {
  const dispatcher = dispatcherFor(proxyUrl);

  return {
    fail: (kind, message) => new FetcherFailure(kind, message),
    fetch: async (url, init = {}) => {
      const { protocol } = new URL(url);

      if (protocol !== 'http:' && protocol !== 'https:') {
        throw new FetcherFailure('error', `refuses to fetch ${protocol} urls`);
      }

      const signals = [AbortSignal.timeout(timeoutMs)];

      if (signal) {
        signals.push(signal);
      }

      return (await undiciFetch(url, {
        method: init.method ?? 'GET',
        headers: init.headers,
        signal: AbortSignal.any(signals),
        redirect: 'follow',
        ...(dispatcher ? { dispatcher } : {}),
      })) as unknown as Response;
    },
  };
};

export class DownloadTooBigError extends Error {
  constructor(limit: number) {
    super(`file is larger than ${Math.round(limit / 1024 / 1024)} MB`);
    this.name = 'DownloadTooBigError';
  }
}

/** Reads a file into memory, refusing anything past `maxBytes` before it is buffered. */
export const downloadCapped = async (
  host: FetcherHost,
  url: string,
  headers: Record<string, string> | undefined,
  maxBytes: number,
): Promise<{ contents: Buffer; contentType: string; disposition: string }> => {
  let response: Response;

  try {
    response = await host.fetch(url, {
      headers: { 'User-Agent': USER_AGENT, ...(headers ?? {}) },
    });
  } catch (error) {
    throw asFailure(host, error);
  }

  if (!response.ok || !response.body) {
    await response.body?.cancel().catch((): void => undefined);
    throw host.fail(
      response.status >= 500 ? 'unreachable' : 'error',
      `download answered ${response.status}`,
    );
  }

  // Catalogs answer a failed conversion or a captcha with a page, not a book.
  if (
    (response.headers.get('content-type') ?? '')
      .toLowerCase()
      .startsWith('text/html')
  ) {
    await response.body.cancel().catch((): void => undefined);
    throw host.fail('error', 'answered with a web page instead of a file');
  }

  const declared = Number(response.headers.get('content-length') ?? '');

  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body.cancel().catch((): void => undefined);
    throw new DownloadTooBigError(maxBytes);
  }

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    total += value.byteLength;

    if (total > maxBytes) {
      await reader.cancel().catch((): void => undefined);
      throw new DownloadTooBigError(maxBytes);
    }

    chunks.push(Buffer.from(value));
  }

  return {
    contents: Buffer.concat(chunks),
    contentType: (response.headers.get('content-type') ?? '').split(';')[0],
    disposition: response.headers.get('content-disposition') ?? '',
  };
};
