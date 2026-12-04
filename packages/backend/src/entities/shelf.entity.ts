import type {
  BookFetcherType,
  BookRequestStatus,
} from '@vault/common/constants';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { jsonTransformer, modernBool, TIMESTAMP_NULLABLE } from './columns';

const CREATED_AT = {
  name: 'created_at',
  type: 'timestamp',
  precision: 0,
  default: () => 'CURRENT_TIMESTAMP',
} as const;

const UPDATED_AT = {
  ...CREATED_AT,
  name: 'updated_at',
  onUpdate: 'CURRENT_TIMESTAMP',
} as const;

/** A catalog's settings; one row per known catalog type. */
@Entity('book_fetcher')
export class BookFetcher {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Index('uq_book_fetcher_type', { unique: true })
  @Column({ type: 'varchar', length: 32 })
  type: BookFetcherType;

  @Column(modernBool({ nullable: false, default: 0 }))
  enabled: boolean;

  /** Mirrors, tried in order after the last working one. */
  @Column({
    type: 'text',
    nullable: true,
    transformer: jsonTransformer<string[]>([]),
  })
  addresses: string[];

  @Column({
    name: 'last_working_address',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  lastWorkingAddress: string | null;

  @Column({ name: 'proxy_url', type: 'varchar', length: 512, default: '' })
  proxyUrl: string;

  @Column({ type: 'varchar', length: 512, nullable: true })
  credential: string | null;

  @Column({
    type: 'text',
    nullable: true,
    transformer: jsonTransformer<Record<string, string | boolean>>({}),
  })
  settings: Record<string, string | boolean>;

  @UpdateDateColumn(UPDATED_AT)
  updatedAt: Date;
}

/** What a download request holds of the release it was made for. */
export interface StoredRelease {
  /** The mirror the release was found on. */
  address: string;
  guid: string;
  title: string;
  bookTitle?: string;
  author?: string | null;
  downloadUrl: string | null;
  sizeBytes: number | null;
  format: string;
  language?: string | null;
}

/** A user's request to download a book; a `done` one has become a shelf book. */
@Entity('book_request')
@Index('idx_book_request_status', ['status', 'id'])
@Index('idx_book_request_user', ['userId', 'status'])
export class BookRequest {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ name: 'user_id', type: 'int' })
  userId: number;

  @Column({ type: 'varchar', length: 255 })
  query: string;

  @Column({ type: 'varchar', length: 16 })
  status: BookRequestStatus;

  @Column({ type: 'varchar', length: 32 })
  fetcher: BookFetcherType;

  @Column({ type: 'text', transformer: jsonTransformer<StoredRelease>(null) })
  release: StoredRelease;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ name: 'node_id', type: 'int', nullable: true })
  nodeId: number | null;

  @Column({ name: 'started_at', ...TIMESTAMP_NULLABLE })
  startedAt: Date | null;

  @CreateDateColumn(CREATED_AT)
  createdAt: Date;

  @UpdateDateColumn(UPDATED_AT)
  updatedAt: Date;
}
