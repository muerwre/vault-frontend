import { BookFetcher } from './book-fetcher.entity';
import { Comment } from './comment.entity';
import { Embed } from './embed.entity';
import { File } from './file.entity';
import { CommentLikesOrphan, CommentUserLike, Like } from './like.entity';
import { ExternalMedia, ExternalMediaRef, MediaJob } from './media.entity';
import { Message } from './message.entity';
import { NodeSocialPublication, NodeWatch } from './node-extras.entity';
import { Node } from './node.entity';
import {
  AppNotification,
  NotificationSettings,
  NotificationsOrphan,
  UserNotification,
  UserNotificationProcessed,
  UserNotificationSentOrphan,
} from './notification.entity';
import { RegistrationRequest } from './registration-request.entity';
import { RestoreCode, Social } from './social.entity';
import { Tag } from './tag.entity';
import { Token } from './token.entity';
import { UserProfile } from './user-profile.entity';
import { User } from './user.entity';
import { UsernameHistory } from './username-history.entity';
import { MessageView, NodeView } from './views.entity';

export * from './book-fetcher.entity';
export * from './columns';
export * from './comment.entity';
export * from './embed.entity';
export * from './file.entity';
export * from './like.entity';
export * from './media.entity';
export * from './message.entity';
export * from './node-extras.entity';
export * from './node.entity';
export * from './notification.entity';
export * from './registration-request.entity';
export * from './social.entity';
export * from './tag.entity';
export * from './token.entity';
export * from './user-profile.entity';
export * from './user.entity';
export * from './username-history.entity';
export * from './views.entity';

/**
 * Every entity, listed explicitly — globs break under ncc bundling.
 *
 * Covers every table, including the dead ones, so `migration:generate` can
 * prove zero drift against the full schema.
 */
export const ENTITIES = [
  // legacy dialect (utf8mb3, int(11), FKs)
  User,
  Node,
  Comment,
  File,
  Tag,
  Message,
  Social,
  RestoreCode,
  Token,
  Like,
  NodeView,
  MessageView,
  Embed,
  // modern dialect (utf8mb4, int(10) unsigned, no FKs)
  CommentUserLike,
  CommentLikesOrphan,
  UserNotification,
  NotificationsOrphan,
  UserNotificationProcessed,
  UserNotificationSentOrphan,
  AppNotification,
  NotificationSettings,
  NodeSocialPublication,
  NodeWatch,
  // media cache (utf8mb4, no FKs)
  ExternalMedia,
  ExternalMediaRef,
  MediaJob,
  // registration (utf8mb4, no FKs)
  RegistrationRequest,
  // profile page (utf8mb4, FK to user)
  UserProfile,
  // reserved former usernames (legacy collation, FK to user)
  UsernameHistory,
  // shelf search (utf8mb4, no FKs)
  BookFetcher,
];
