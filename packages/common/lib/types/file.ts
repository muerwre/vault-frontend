import type { DocumentFormat, FileType, UploadTarget } from '../constants/file';

/**
 * `file.metadata` JSON blob. `duration` is a number here, unlike on embeds.
 * On a document, `width`, `height` and `dominant_color` describe its cover.
 */
export interface FileMetadata {
  width?: number;
  height?: number;
  id3title?: string;
  id3artist?: string;
  title?: string;
  duration?: number;
  dominant_color?: string;
  /** What an image shows, in its uploader's words. */
  description?: string;
  document_format?: DocumentFormat;
  document_title?: string;
  document_author?: string;
  /** `REMOTE_CURRENT://` url of the cover image extracted from a document. */
  cover?: string;
}

/**
 * Wire shape of a file. Casing is inconsistent by design:
 * `createdAt`/`updatedAt` are camelCase, `user_id`/`node_id` snake_case.
 */
export interface IFile {
  id: number;
  name: string;
  orig_name: string;
  path: string;
  full_path: string;
  url: string;
  size: number;
  type?: FileType;
  mime: string;
  metadata?: FileMetadata;

  user_id?: number;
  node_id?: number;
  target?: UploadTarget;

  createdAt?: string;
  updatedAt?: string;
}
