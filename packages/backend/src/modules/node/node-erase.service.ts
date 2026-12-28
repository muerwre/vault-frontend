import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { NOTIFICATION_ITEM_TYPES } from '@vault/common/constants';
import { type DataSource, In, IsNull, Not } from 'typeorm';

import { Comment } from '../../entities/comment.entity';
import { File } from '../../entities/file.entity';
import { CommentUserLike } from '../../entities/like.entity';
import {
  NodeSocialPublication,
  NodeWatch,
} from '../../entities/node-extras.entity';
import { Node } from '../../entities/node.entity';
import { UserNotification } from '../../entities/notification.entity';
import { COMMENT_ITEM_TYPES } from '../notifications/notification.rules';

/** Erases nodes for good. */
@Injectable()
export class NodeEraseService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Erases a deleted node and everything that hangs on it. Returns false when
   * there is no such node or it is not deleted, which is checked under a lock
   * so a node restored meanwhile survives.
   *
   * Its files are released, not removed. Comments, likes, views and junction
   * rows go by cascade; tables without foreign keys are cleared by hand, except
   * media links, which the media cleanup drops.
   */
  erase(id: number): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const node = await manager.findOne(Node, {
        where: { id, deletedAt: Not(IsNull()) },
        lock: { mode: 'pessimistic_write' },
      });

      if (!node) {
        return false;
      }

      const comments = await manager.find(Comment, {
        where: { nodeId: id },
        select: { id: true, filesOrder: true },
      });
      const commentIds = comments.map((comment) => comment.id);

      if (commentIds.length > 0) {
        await manager.delete(CommentUserLike, { commentId: In(commentIds) });
        await manager.delete(UserNotification, {
          type: In([...COMMENT_ITEM_TYPES]),
          itemId: In(commentIds),
        });
      }

      await manager.delete(UserNotification, {
        type: NOTIFICATION_ITEM_TYPES.NODE,
        itemId: id,
      });
      await manager.delete(NodeWatch, { nodeId: id });
      await manager.delete(NodeSocialPublication, { nodeId: id });
      await manager.delete(Node, { id });

      const fileIds = [
        ...(node.filesOrder ?? []),
        ...(node.coverId ? [node.coverId] : []),
        ...comments.flatMap((comment) => comment.filesOrder ?? []),
      ];

      if (fileIds.length > 0) {
        await manager.update(File, { id: In(fileIds) }, { target: null });
      }

      return true;
    });
  }
}
