import { BackendClient } from './backend';
import { AvailabilityMonitor, Catalogs } from './catalogs';
import { loadConfig } from './config';
import { DownloadQueue } from './downloads';
import { describeError, log } from './log';
import { createBookFetcherServer } from './server';
import { FetcherStore } from './store';

const main = async () => {
  const config = loadConfig();
  const store = new FetcherStore(config.settingsPath);

  await store.load();

  const catalogs = new Catalogs(store, config.searchTimeoutMs);
  const monitor = new AvailabilityMonitor(store, catalogs);
  const queue = new DownloadQueue(
    new BackendClient(config.backendUrl, config.key),
    store,
    {
      concurrency: config.concurrency,
      timeoutMs: config.downloadTimeoutMs,
      maxBytes: config.maxDownloadBytes,
    },
  );
  const server = createBookFetcherServer({
    key: config.key,
    store,
    catalogs,
    queue,
  });

  server.listen(config.port, () =>
    log.info(
      `book fetcher on :${config.port}, settings in ${config.settingsPath}, reporting to ${config.backendUrl}`,
    ),
  );
  monitor.start();

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      log.info(`${signal}: closing`);
      monitor.stop();
      // Downloads in progress are handed over again by the backend.
      server.close(() => process.exit(0));
    });
  }
};

main().catch((error) => {
  log.error(describeError(error));
  process.exit(1);
});
