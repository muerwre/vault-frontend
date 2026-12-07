import {
  RELEASE_TOKEN_TTL_MS,
  signRelease,
  verifyRelease,
  type ReleaseClaim,
} from './release-token';

const claim: ReleaseClaim = {
  fetcher: 'flibusta',
  uid: 7,
  release: {
    address: 'https://flibusta.is',
    guid: '1',
    title: 'Книга',
    downloadUrl: 'https://flibusta.is/b/1/fb2',
    sizeBytes: null,
    format: 'fb2',
  },
};

describe('release token', () => {
  const token = signRelease(claim, 'secret', 1_000);

  it('round-trips for its user', () => {
    expect(verifyRelease(token, 7, 'secret', 2_000)).toEqual(claim);
  });

  it('is refused for another user, secret or once expired', () => {
    expect(verifyRelease(token, 8, 'secret', 2_000)).toBeNull();
    expect(verifyRelease(token, 7, 'other', 2_000)).toBeNull();
    expect(
      verifyRelease(token, 7, 'secret', 1_000 + RELEASE_TOKEN_TTL_MS + 1),
    ).toBeNull();
  });

  it('is refused when the release is altered', () => {
    const [body, signature] = token.split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());

    payload.r.downloadUrl = 'http://127.0.0.1/admin';

    const forged = `${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${signature}`;

    expect(verifyRelease(forged, 7, 'secret', 2_000)).toBeNull();
    expect(verifyRelease('garbage', 7, 'secret')).toBeNull();
    expect(verifyRelease(undefined, 7, 'secret')).toBeNull();
  });
});
