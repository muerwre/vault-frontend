import type {
  BookFetcherType,
  BookRequestStatus,
} from '@vault/common/constants';
import type { StoredRelease } from '@vault/common/types';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { jsonTransformer, TIMESTAMP_NULLABLE } from './columns';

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

  /** When it was last handed to the fetcher. */
  @Column({ name: 'started_at', ...TIMESTAMP_NULLABLE })
  startedAt: Date | null;

  /** Failed attempts since it was last asked for, by its requester. */
  @Column({ type: 'smallint', unsigned: true, default: 0 })
  attempts: number;

  /** A retried request waits for this. */
  @Column({ name: 'next_attempt_at', ...TIMESTAMP_NULLABLE })
  nextAttemptAt: Date | null;

  @CreateDateColumn(CREATED_AT)
  createdAt: Date;

  @UpdateDateColumn(UPDATED_AT)
  updatedAt: Date;
}
