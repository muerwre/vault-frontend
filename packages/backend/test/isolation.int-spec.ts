import {
  getMediaCacheConfig,
  getSmtpConfig,
  getTelegramConfig,
  getUploadsConfig,
  getVkPublisherConfig,
} from '../src/config/env';

import './helpers/app';

/** Guards `setup-env.js`: `.env.local` may hold working credentials. */
describe('integration specs', () => {
  it('leave the outside world alone', () => {
    expect(getTelegramConfig()).toMatchObject({ token: '', botUsername: '' });
    expect(getVkPublisherConfig().apiKey).toBe('');
    expect(getSmtpConfig().host).toBeFalsy();
    expect(getMediaCacheConfig().enabled).toBe(false);
  });

  it('keep uploads in a directory of their own', () => {
    expect(getUploadsConfig().path).toContain('vault-int-spec-');
  });
});
