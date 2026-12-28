import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { GUEST_USER_ID } from '@vault/common/constants';
import { Repository } from 'typeorm';

import { Node } from '../../entities/node.entity';
import { UserProfile } from '../../entities/user-profile.entity';
import { User } from '../../entities/user.entity';
import { UsernameHistory } from '../../entities/username-history.entity';
import {
  toWireProfile,
  toWireProfileFlow,
  toWireProfileNode,
  toWireString,
  type WireProfile,
  type WireProfileNode,
} from '../../wire/serialize';
import { LabService, type WireLabItem } from '../node/lab.service';
import { applyVisibleToViewer } from '../node/node.predicates';

/** Most rows returned per request by the node listing, and the default. */
export const USER_NODES_LIMIT = 100;

/** Most users suggested for a mention. */
export const USER_SUGGESTIONS_LIMIT = 5;

/** A user suggested for a mention, under their current username. */
export interface WireUserSuggestion {
  username: string;
  /** The avatar's file url. */
  photo: string;
  /** Every former username that matched, the latest first, if any did. */
  former?: string[];
}

export interface WireUserSuggestions {
  users: WireUserSuggestion[];
  /** Nobody else matches, so a longer search only narrows these. */
  complete: boolean;
}

/** Makes `%` and `_`, common in usernames, match themselves in a `LIKE`. */
const escapeLike = (value: string): string => value.replace(/[\\%_]/g, '\\$&');

/** Which of a user's nodes to list. */
export interface UserNodesQuery {
  /** A `created_at` cursor: only older unpinned nodes. */
  after?: Date | null;
  limit?: number;
  /** Kept to nodes whose title or description contains it. */
  search?: string;
}

/** A lab-card item whose node carries the profile's cell look. */
export interface WireProfileItem extends WireLabItem {
  node: WireLabItem['node'] & { has_profile_flow: boolean };
}

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(UserProfile)
    private readonly profiles: Repository<UserProfile>,
    @InjectRepository(Node) private readonly nodes: Repository<Node>,
    @InjectRepository(UsernameHistory)
    private readonly usernameHistory: Repository<UsernameHistory>,
    private readonly lab: LabService,
  ) {}

  /**
   * Lookup is by username, current or former: a name the user renamed away
   * from finds them too, and the response carries their current one.
   * Soft-deleted accounts are not found.
   */
  async getProfile(username: string): Promise<WireProfile | null> {
    const user = await this.findByUsername(username, true);

    if (!user) {
      return null;
    }

    return toWireProfile(
      user,
      await this.profiles.findOneBy({ userId: user.id }),
    );
  }

  /** Like {@link getProfile}: a former username finds its owner as well. */
  async findByUsername(
    username: string,
    withFiles = false,
  ): Promise<User | null> {
    const current = await this.findLive(
      'user.username = :username',
      {
        username,
      },
      withFiles,
    );

    if (current) {
      return current;
    }

    const former = await this.usernameHistory.findOneBy({ username });

    return former
      ? this.findLive('user.id = :id', { id: former.userId }, withFiles)
      : null;
  }

  /**
   * Users whose current or former username contains `search`: exact matches
   * first, then names starting with it, then the rest, recently seen first.
   */
  async suggest(search: string): Promise<WireUserSuggestions> {
    // Names hold no characters outside the basic plane, and their column's
    // charset cannot be compared with one.
    if (/[\u{10000}-\u{10FFFF}]/u.test(search)) {
      return { users: [], complete: true };
    }

    const prefix = `${escapeLike(search)}%`;
    const part = `%${prefix}`;

    const rows: {
      username: string;
      photo: string | null;
      former: string | null;
    }[] = await this.users.query(
      `SELECT user.username, file.url AS photo,
              GROUP_CONCAT(h.username ORDER BY h.id DESC SEPARATOR '\n') AS former
         FROM user
         LEFT JOIN file ON file.id = user.photoId
         LEFT JOIN username_history h
                ON h.userId = user.id AND h.username LIKE ?
        WHERE user.deleted_at IS NULL
          AND (user.username LIKE ? OR h.id IS NOT NULL)
        GROUP BY user.id, user.username, file.url, user.last_seen
        ORDER BY MAX(user.username = ? OR COALESCE(h.username = ?, 0)) DESC,
                 MAX(user.username LIKE ? OR COALESCE(h.username LIKE ?, 0)) DESC,
                 user.last_seen DESC, user.id
        LIMIT ${USER_SUGGESTIONS_LIMIT + 1}`,
      [part, part, search, search, prefix, prefix],
    );

    return {
      users: rows.slice(0, USER_SUGGESTIONS_LIMIT).map((row) => ({
        username: row.username,
        photo: toWireString(row.photo),
        ...(row.former && { former: row.former.split('\n') }),
      })),
      complete: rows.length <= USER_SUGGESTIONS_LIMIT,
    };
  }

  private findLive(
    where: string,
    params: Record<string, unknown>,
    withFiles: boolean,
  ): Promise<User | null> {
    const query = this.users.createQueryBuilder('user');

    if (withFiles) {
      query
        .leftJoinAndSelect('user.photo', 'photo')
        .leftJoinAndSelect('user.cover', 'cover');
    }

    return query
      .where(where, params)
      .andWhere('user.deleted_at IS NULL')
      .getOne();
  }

  /**
   * A user's nodes as flow cells, or with `full`, as lab-card items: full
   * nodes with their comment counts, enough for the profile to draw either
   * view from one listing. Both carry the profile's own cell look in `flow`.
   * See `findUserNodes` for which nodes and in what order.
   */
  async getUserNodes(
    userId: number,
    uid: number,
    { full = false, ...query }: UserNodesQuery & { full?: boolean } = {},
  ): Promise<WireProfileNode[] | WireProfileItem[]> {
    const rows = await this.findUserNodes(userId, uid !== GUEST_USER_ID, query);

    if (!full) {
      return rows.map(toWireProfileNode);
    }

    const items = await this.lab.toItems(rows, uid);

    return items.map((item, index) => ({
      ...item,
      node: {
        ...item.node,
        flow: toWireProfileFlow(rows[index]),
        has_profile_flow: !!rows[index].settings?.profile_flow,
      },
    }));
  }

  /**
   * A user's nodes: the ones the author pinned, newest first, then the rest,
   * newest first, wherever each is listed. `after` is a `created_at` cursor
   * over the unpinned ones; pinned nodes come only with the first page and do
   * not count against its `limit`. Guests see no lab nodes. A `limit` that is
   * not a whole number within `1..USER_NODES_LIMIT` falls back to the maximum.
   * `search` keeps the nodes whose title or description contains it.
   */
  private async findUserNodes(
    userId: number,
    isUser: boolean,
    { after = null, limit, search = '' }: UserNodesQuery,
  ): Promise<Node[]> {
    const take =
      limit && Number.isInteger(limit) && limit > 0 && limit <= USER_NODES_LIMIT
        ? limit
        : USER_NODES_LIMIT;

    const base = () => {
      const query = applyVisibleToViewer(
        this.nodes
          .createQueryBuilder('node')
          .leftJoinAndSelect('node.user', 'user')
          .leftJoinAndSelect('user.photo', 'userPhoto')
          .where('node.userId = :userId', { userId }),
        'node',
        isUser,
      ).orderBy('node.created_at', 'DESC');

      if (search) {
        query.andWhere(
          "(node.title LIKE CONCAT('%', :search, '%') OR node.description LIKE CONCAT('%', :search, '%'))",
          { search },
        );
      }

      return query;
    };

    const rest = base().andWhere('node.is_pinned = 0');

    if (after) {
      rest.andWhere('node.created_at < :after', { after });
    }

    const [pinned, rows] = await Promise.all([
      after
        ? Promise.resolve([])
        : base()
            .andWhere('node.is_pinned = 1')
            .limit(USER_NODES_LIMIT)
            .getMany(),
      rest.limit(take).getMany(),
    ]);

    return [...pinned, ...rows];
  }
}
