import type { BookFetcherType } from '@vault/common/constants';
import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { jsonTransformer, modernBool } from './columns';

/** A catalog the shelf searches; one row per known catalog type. */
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

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamp',
    precision: 0,
    default: () => 'CURRENT_TIMESTAMP',
    onUpdate: 'CURRENT_TIMESTAMP',
  })
  updatedAt: Date;
}
