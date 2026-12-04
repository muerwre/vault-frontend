import { readFile } from 'fs/promises';

import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { NODE_TYPES } from '@vault/common/constants';
import type { FileMetadata } from '@vault/common/types';
import { Repository } from 'typeorm';

import { getUploadsConfig } from '../../config/env';
import { File } from '../../entities/file.entity';
import { Node } from '../../entities/node.entity';
import { parseDocumentIsolated } from '../upload/documents';
import { resolveUploadPath } from '../upload/upload.paths';
import {
  DOCUMENT_DETAILS_VERSION,
  documentDetails,
} from '../upload/upload.service';

const BATCH = 20;

/**
 * Reads description, year, language and genres out of shelf books stored
 * before those were kept. User edits win: a field already set stays as is.
 */
@Injectable()
export class ShelfBackfillService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger('ShelfBackfill');
  private running?: Promise<unknown>;
  private stopped = false;

  constructor(
    @InjectRepository(Node) private readonly nodes: Repository<Node>,
    @InjectRepository(File) private readonly files: Repository<File>,
  ) {}

  onApplicationBootstrap(): void {
    this.running = this.run().catch((error) =>
      this.logger.warn(
        `backfill stopped: ${error instanceof Error ? error.message : error}`,
      ),
    );
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    await this.running;
  }

  async run(): Promise<number> {
    const seen = new Set<number>();
    let updated = 0;

    while (!this.stopped) {
      const files = await this.pending([...seen]);

      if (files.length === 0) {
        break;
      }

      for (const file of files) {
        if (this.stopped) {
          break;
        }

        seen.add(file.id);
        updated += (await this.fill(file)) ? 1 : 0;
      }
    }

    if (updated > 0) {
      this.logger.log(`read details of ${updated} shelf books`);
    }

    return updated;
  }

  /** Files of live shelf books not yet read at the current version. */
  private async pending(skip: number[]): Promise<File[]> {
    const query = this.nodes
      .createQueryBuilder('node')
      .innerJoinAndSelect('node.files', 'file')
      .where('node.type = :type AND node.deleted_at IS NULL', {
        type: NODE_TYPES.DOCUMENT,
      })
      .andWhere('file.deleted_at IS NULL')
      .andWhere(`(file.metadata NOT LIKE :marker OR file.metadata IS NULL)`, {
        marker: `%"document_details_version":${DOCUMENT_DETAILS_VERSION}%`,
      })
      .orderBy('node.id', 'ASC')
      .take(BATCH);

    if (skip.length > 0) {
      query.andWhere('file.id NOT IN (:...skip)', { skip });
    }

    const nodes = await query.getMany();

    return nodes.flatMap((node) => node.files ?? []);
  }

  /**
   * True when the file was read. One that cannot be parsed is marked and
   * skipped; one missing from disk is left for a later run, since that is a
   * matter of configuration rather than of the file.
   */
  private async fill(file: File): Promise<boolean> {
    const metadata = (file.metadata ?? {}) as FileMetadata;
    const path = resolveUploadPath(
      getUploadsConfig().path,
      file.fullPath ?? '',
    );

    if (!path || !metadata.document_format) {
      return false;
    }

    let contents: Buffer;

    try {
      contents = await readFile(path);
    } catch {
      return false;
    }

    let details: FileMetadata = {
      document_details_version: DOCUMENT_DETAILS_VERSION,
    };

    try {
      details = documentDetails(
        await parseDocumentIsolated(contents, metadata.document_format),
      );
    } catch (error) {
      this.logger.warn(
        `could not read file ${file.id}: ${
          error instanceof Error ? error.message : error
        }`,
      );
    }

    // Read again: the owner may have saved while the file was parsed.
    const current = (await this.files.findOne({ where: { id: file.id } }))
      ?.metadata as FileMetadata | undefined;

    if (
      !current ||
      current.document_details_version === DOCUMENT_DETAILS_VERSION
    ) {
      return false;
    }

    await this.files.update(file.id, {
      metadata: {
        ...details,
        ...withoutEmpty(current),
        document_details_version: DOCUMENT_DETAILS_VERSION,
      },
    });

    return Object.keys(details).length > 1;
  }
}

/** Fields worth keeping over a fresh reading: anything but empty values. */
const withoutEmpty = (metadata: FileMetadata): FileMetadata =>
  Object.fromEntries(
    Object.entries(metadata).filter(
      ([, value]) =>
        value !== '' &&
        value !== undefined &&
        value !== null &&
        !(Array.isArray(value) && value.length === 0),
    ),
  ) as FileMetadata;
