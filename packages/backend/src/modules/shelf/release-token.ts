import { createHash, createHmac, timingSafeEqual } from 'crypto';

import type { BookFetcherType } from '@vault/common/constants';

import type { StoredRelease } from '../../entities/shelf.entity';

/** How long a search result may be turned into a request. */
export const RELEASE_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export interface ReleaseClaim {
  fetcher: BookFetcherType;
  uid: number;
  release: StoredRelease;
}

interface Payload {
  f: BookFetcherType;
  u: number;
  t: number;
  r: StoredRelease;
}

/** Derived from the app secret but distinct from it, so a token signs nothing else. */
const keyFor = (secret: string): Buffer =>
  createHash('sha256').update(`shelf-release:${secret}`).digest();

const sign = (body: string, secret: string): string =>
  createHmac('sha256', keyFor(secret)).update(body).digest('base64url');

/**
 * A release as handed to the client: the download url and mirror stay
 * server-chosen, since a request can only name a release by this token.
 */
export const signRelease = (
  claim: ReleaseClaim,
  secret: string,
  now = Date.now(),
): string => {
  const payload: Payload = {
    f: claim.fetcher,
    u: claim.uid,
    t: now,
    r: claim.release,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');

  return `${body}.${sign(body, secret)}`;
};

/** The claim, or null when the token is forged, expired or someone else's. */
export const verifyRelease = (
  token: unknown,
  uid: number,
  secret: string,
  now = Date.now(),
): ReleaseClaim | null => {
  if (typeof token !== 'string' || token.length > 16_384) {
    return null;
  }

  const [body, signature, ...rest] = token.split('.');

  if (!body || !signature || rest.length > 0) {
    return null;
  }

  const expected = Buffer.from(sign(body, secret));
  const actual = Buffer.from(signature);

  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }

  let payload: Payload;

  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (
    payload.u !== uid ||
    typeof payload.t !== 'number' ||
    now - payload.t > RELEASE_TOKEN_TTL_MS ||
    !payload.r
  ) {
    return null;
  }

  return { fetcher: payload.f, uid: payload.u, release: payload.r };
};
