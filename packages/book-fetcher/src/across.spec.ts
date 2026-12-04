import { acrossAddresses, AllAddressesFailedError } from './across';
import { FetcherFailure } from './fetchers';
import type { StoredFetcher } from './store';

const fetcher = (): StoredFetcher => ({
  type: 'flibusta',
  enabled: true,
  available: null,
  checked_at: null,
  addresses: ['https://a', 'https://b', 'https://c'],
  last_working_address: 'https://b',
  proxy_url: '',
  credential: null,
  settings: {},
});

describe('acrossAddresses', () => {
  it('starts with the last working address', async () => {
    const tried: string[] = [];
    const result = await acrossAddresses(fetcher(), async (config) => {
      tried.push(config.baseUrl);
      return 'found';
    });

    expect(tried).toEqual(['https://b']);
    expect(result).toEqual({ address: 'https://b', result: 'found' });
  });

  it('moves on when one fails, in order', async () => {
    const tried: string[] = [];
    const result = await acrossAddresses(fetcher(), async (config) => {
      tried.push(config.baseUrl);

      if (config.baseUrl !== 'https://c') {
        throw new FetcherFailure('unreachable', 'down');
      }

      return 'found';
    });

    expect(tried).toEqual(['https://b', 'https://a', 'https://c']);
    expect(result.address).toBe('https://c');
  });

  it('gives defaults for settings the backend left out', async () => {
    await acrossAddresses(fetcher(), async (config) => {
      expect(config.settings.opdsRoot).toBe('/opds');
    });
  });

  it('calls a failure transient only when every mirror failed on the network', async () => {
    const network = await acrossAddresses(fetcher(), async () => {
      throw new FetcherFailure('timeout', 'slow');
    }).catch((error) => error);

    expect(network).toBeInstanceOf(AllAddressesFailedError);
    expect(network.transient).toBe(true);

    const refused = await acrossAddresses(fetcher(), async (config) => {
      throw new FetcherFailure(
        config.baseUrl === 'https://a' ? 'error' : 'timeout',
        'nope',
      );
    }).catch((error) => error);

    expect(refused.transient).toBe(false);
  });
});
