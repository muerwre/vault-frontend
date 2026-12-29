import { fetch } from 'undici';

import { TelegramTransport } from './telegram.transport';

jest.mock('undici', () => ({
  ...jest.requireActual('undici'),
  fetch: jest.fn(),
}));

const fetchMock = fetch as unknown as jest.Mock;

const answer = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status }),
  );

describe('TelegramTransport.call', () => {
  const env = process.env;

  beforeEach(() => {
    fetchMock.mockReset();
    process.env = {
      ...env,
      TELEGRAM_TOKEN: '1:spec',
      TELEGRAM_PROXY_URL: '',
    };
  });

  afterAll(() => {
    process.env = env;
  });

  it('posts the payload and returns the result', async () => {
    answer({ ok: true, result: { id: 7 } });
    const { signal } = new AbortController();

    await expect(
      new TelegramTransport().call('sendMessage', { text: 'hi' }, signal),
    ).resolves.toEqual({ id: 7 });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.telegram.org/bot1:spec/sendMessage');
    expect(init).toMatchObject({ method: 'POST', body: '{"text":"hi"}' });
    expect(init.signal).toBe(signal);
    expect(init.dispatcher).toBeUndefined();
  });

  it('throws what Telegram says is wrong, or the status', async () => {
    const transport = new TelegramTransport();

    answer({ ok: false, description: 'chat not found' }, 400);
    await expect(transport.call('sendMessage')).rejects.toThrow(
      'telegram sendMessage failed: chat not found',
    );

    answer({}, 502);
    await expect(transport.call('getMe')).rejects.toThrow('getMe failed: 502');
  });

  it('refuses to call without a token', async () => {
    process.env.TELEGRAM_TOKEN = '';
    const transport = new TelegramTransport();

    expect(transport.isEnabled).toBe(false);
    await expect(transport.call('getMe')).rejects.toThrow('not configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('goes through the proxy, resolved once', async () => {
    process.env.TELEGRAM_PROXY_URL = 'socks5://127.0.0.1:9050';
    const transport = new TelegramTransport();

    answer({ ok: true, result: null });
    answer({ ok: true, result: null });
    await transport.call('getMe');
    await transport.call('getMe');

    const [first, second] = fetchMock.mock.calls.map(
      ([, init]) => init.dispatcher,
    );
    expect(first).toBeDefined();
    expect(second).toBe(first);
  });

  it('ignores a malformed proxy url', async () => {
    process.env.TELEGRAM_PROXY_URL = 'not a url';

    answer({ ok: true, result: 1 });
    await expect(new TelegramTransport().call('getMe')).resolves.toBe(1);
    expect(fetchMock.mock.calls[0][1].dispatcher).toBeUndefined();
  });
});
