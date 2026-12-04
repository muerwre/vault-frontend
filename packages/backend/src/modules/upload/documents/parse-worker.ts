import { parentPort, workerData } from 'worker_threads';

import type { DocumentFormat } from '@vault/common/constants';

import { InvalidDocumentError } from './errors';

import { parseDocument } from '.';

export interface ParseRequest {
  contents: Uint8Array;
  format: DocumentFormat;
}

export type ParseReply =
  | {
      kind: 'parsed';
      title: string;
      author: string;
      description?: string;
      year?: string;
      language?: string;
      genres?: string[];
      cover?: Uint8Array;
    }
  | { kind: 'invalid' | 'failed'; message: string };

const { contents, format } = workerData as ParseRequest;

let reply: ParseReply;

try {
  const parsed = parseDocument(Buffer.from(contents), format);

  reply = {
    kind: 'parsed',
    title: parsed.title,
    author: parsed.author,
    description: parsed.description,
    year: parsed.year,
    language: parsed.language,
    genres: parsed.genres,
    cover: parsed.cover,
  };
} catch (error) {
  reply = {
    kind: error instanceof InvalidDocumentError ? 'invalid' : 'failed',
    message: error instanceof Error ? error.message : String(error),
  };
}

parentPort?.postMessage(reply);
