import { TelegramBot, type TelegramUpdate } from './telegram.bot';

/** A transport answering `getUpdates` from a script, then waiting for the abort. */
const makeTransport = (script: Array<TelegramUpdate[] | Error>) => {
  const offsets: number[] = [];

  return {
    offsets,
    call: jest.fn(
      async (
        method: string,
        payload: { offset?: number },
        signal?: AbortSignal,
      ) => {
        if (method === 'getMe') {
          return { username: 'spec_bot' };
        }

        offsets.push(payload.offset);
        const next = script.shift();

        if (next instanceof Error) {
          throw next;
        }

        return (
          next ??
          new Promise((_, reject) =>
            signal.addEventListener('abort', () =>
              reject(new Error('aborted')),
            ),
          )
        );
      },
    ),
  };
};

const makeBot = (transport: object) =>
  new TelegramBot(transport as never, {} as never, {} as never);

const settle = async () => {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
};

describe('TelegramBot polling', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = {
      ...env,
      TELEGRAM_TOKEN: '1:spec',
      TELEGRAM_BOT_USERNAME: 'spec_bot',
    };
  });

  afterEach(() => {
    jest.useRealTimers();
    process.env = env;
  });

  it('stays off without a username', async () => {
    process.env.TELEGRAM_BOT_USERNAME = '';
    const transport = makeTransport([]);
    const bot = makeBot(transport);

    bot.onApplicationBootstrap();
    await bot.onModuleDestroy();

    expect(transport.call).not.toHaveBeenCalled();
  });

  it('acknowledges every update, one that fails included, and stops on shutdown', async () => {
    const transport = makeTransport([[{ update_id: 4 }, { update_id: 5 }], []]);
    const bot = makeBot(transport);
    const handle = jest
      .spyOn(bot, 'handleUpdate')
      .mockRejectedValueOnce(new Error('broken'))
      .mockResolvedValueOnce(undefined);

    bot.onApplicationBootstrap();
    await settle();
    await bot.onModuleDestroy();

    expect(handle).toHaveBeenCalledTimes(2);
    expect(transport.offsets).toEqual([0, 6, 6]);
  });

  it('waits longer after each failure in a row', async () => {
    jest.useFakeTimers();
    const transport = makeTransport([new Error('down'), new Error('down')]);
    const bot = makeBot(transport);

    bot.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(4_999);
    expect(transport.offsets).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(transport.offsets).toHaveLength(2);
    await jest.advanceTimersByTimeAsync(9_999);
    expect(transport.offsets).toHaveLength(2);
    await jest.advanceTimersByTimeAsync(1);
    expect(transport.offsets).toHaveLength(3);

    await bot.onModuleDestroy();
  });
});
