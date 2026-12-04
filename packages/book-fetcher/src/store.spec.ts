import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

import { FetcherStore, InvalidSettingsError, toWireFetcher } from './store';

const fileIn = () =>
  join(mkdtempSync(join(tmpdir(), 'book-fetcher-')), 'f.json');

describe('FetcherStore', () => {
  it('writes an entry for every known catalog on first start', async () => {
    const path = fileIn();
    const store = new FetcherStore(path);

    await store.load();

    const saved = JSON.parse(readFileSync(path, 'utf8')).fetchers;

    expect(saved.map((it: { type: string }) => it.type).sort()).toEqual([
      'flibusta',
      'inpx-web',
      'libgen',
    ]);
    expect(store.get('inpx-web')?.enabled).toBe(true);
    expect(store.get('flibusta')?.settings.opdsRoot).toBe('/opds');
  });

  it('keeps saved settings, adds missing catalogs, disables unknown ones', async () => {
    const path = fileIn();

    writeFileSync(
      path,
      JSON.stringify({
        fetchers: [
          { type: 'flibusta', enabled: true, addresses: ['https://f.example'] },
          { type: 'gone', enabled: true, addresses: ['https://x.example'] },
        ],
      }),
    );

    const store = new FetcherStore(path);

    await store.load();

    expect(store.get('flibusta')).toMatchObject({
      enabled: true,
      addresses: ['https://f.example'],
      settings: { opdsRoot: '/opds' },
    });
    expect(store.get('libgen')).toBeDefined();
    expect(store.list().some((it) => (it.type as string) === 'gone')).toBe(
      false,
    );

    const saved = JSON.parse(readFileSync(path, 'utf8')).fetchers;

    expect(saved.find((it: { type: string }) => it.type === 'gone')).toEqual({
      type: 'gone',
      enabled: false,
      addresses: ['https://x.example'],
    });
  });

  it('validates and normalises an admin’s changes', async () => {
    const store = new FetcherStore(fileIn());

    await store.load();

    const updated = await store.update('flibusta', {
      addresses: ['https://a.example/', 'https://a.example'],
      proxy_url: 'socks5://127.0.0.1:1080',
      settings: { formats: 'epub', unknown: 'x', opdsRoot: 3 as never },
    });

    expect(updated.addresses).toEqual(['https://a.example']);
    expect(updated.settings).toEqual({ opdsRoot: '/opds', formats: 'epub' });

    await expect(
      store.update('flibusta', { addresses: ['ftp://x'] }),
    ).rejects.toBeInstanceOf(InvalidSettingsError);
    await expect(
      store.update('flibusta', { proxy_url: 'gopher://x' }),
    ).rejects.toBeInstanceOf(InvalidSettingsError);
    await expect(
      store.update('inpx-web', {
        addresses: ['https://a.example', 'https://b.example'],
      }),
    ).rejects.toBeInstanceOf(InvalidSettingsError);
  });

  it('never shows the credential itself', async () => {
    const store = new FetcherStore(fileIn());

    await store.load();

    const wire = toWireFetcher(
      await store.update('inpx-web', { credential: 'user:secret' }),
    );

    expect(wire.has_credential).toBe(true);
    expect(JSON.stringify(wire)).not.toContain('secret');
  });
});
