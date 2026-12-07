import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { legacyVarchar } from './columns';
import { User } from './user.entity';

/**
 * Names users have renamed away from. A name here stays reserved for its
 * owner: nobody else may take it, and its profile address leads to the
 * owner's current one. Mentions in texts keep the old name. Compared with the
 * same collation as `user.username`, so case never matters.
 */
@Entity('username_history')
export class UsernameHistory {
  @PrimaryGeneratedColumn({ type: 'int' })
  id: number;

  @Column({ name: 'userId', type: 'int' })
  userId: number;

  @Index('uq_username_history_username', { unique: true })
  @Column(legacyVarchar())
  username: string;

  @Column({
    name: 'created_at',
    type: 'timestamp',
    precision: 0,
    default: () => 'CURRENT_TIMESTAMP',
  })
  createdAt: Date;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'fk_username_history_user',
  })
  user: User;
}
