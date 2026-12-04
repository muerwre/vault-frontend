import { extname, join } from 'path';
import { Worker } from 'worker_threads';

import type { DocumentFormat } from '@vault/common/constants';

import { InvalidDocumentError } from './errors';
import type { ParseReply, ParseRequest } from './parse-worker';
import type { ParsedDocument } from './types';

export interface IsolationLimits {
  timeoutMs: number;
  maxHeapMb: number;
}

export const DEFAULT_LIMITS: IsolationLimits = {
  timeoutMs: 20_000,
  maxHeapMb: 1024,
};

/**
 * The worker's entry. Under ts-node and jest only the TypeScript source
 * exists, so the worker registers a transpiler before loading it.
 */
const spawn = (request: ParseRequest, limits: IsolationLimits): Worker => {
  const ext = extname(__filename);
  const entry = join(__dirname, `parse-worker${ext}`);
  const options = {
    workerData: request,
    resourceLimits: { maxOldGenerationSizeMb: limits.maxHeapMb },
  };

  return ext === '.ts'
    ? new Worker(
        `require('ts-node/register/transpile-only'); require(${JSON.stringify(entry)});`,
        { ...options, eval: true },
      )
    : new Worker(entry, options);
};

/**
 * {@link parseDocument} in a worker thread, so a pathological file — an
 * archive that unpacks to huge XML, millions of tiny elements — costs a
 * bounded amount of time and memory and never blocks the server. A file that
 * exceeds either limit is treated as invalid.
 */
export const parseDocumentIsolated = (
  contents: Buffer,
  format: DocumentFormat,
  limits: IsolationLimits = DEFAULT_LIMITS,
): Promise<ParsedDocument> =>
  new Promise((resolve, reject) => {
    const worker = spawn({ contents, format }, limits);
    let settled = false;

    const settle = (outcome: () => void): void => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      outcome();
    };

    const timer = setTimeout(
      () =>
        settle(() =>
          reject(new InvalidDocumentError('took too long to parse')),
        ),
      limits.timeoutMs,
    );

    worker.once('message', (reply: ParseReply) =>
      settle(() => {
        if (reply.kind === 'parsed') {
          resolve({
            format,
            title: reply.title,
            author: reply.author,
            description: reply.description,
            year: reply.year,
            language: reply.language,
            genres: reply.genres,
            cover: reply.cover ? Buffer.from(reply.cover) : undefined,
          });
        } else if (reply.kind === 'invalid') {
          reject(new InvalidDocumentError(reply.message));
        } else {
          reject(new Error(reply.message));
        }
      }),
    );

    // Running out of heap ends the worker with an error rather than a reply.
    worker.once('error', (error) =>
      settle(() =>
        reject(new InvalidDocumentError(`parser failed: ${error.message}`)),
      ),
    );
    worker.once('exit', (code) =>
      settle(() =>
        reject(new InvalidDocumentError(`parser exited with code ${code}`)),
      ),
    );
  });
