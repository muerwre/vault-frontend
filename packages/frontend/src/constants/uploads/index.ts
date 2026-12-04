import { DOCUMENT_FORMATS } from '@vault/common/constants';

import { IFile } from '~/types';

export const EMPTY_FILE: IFile = {
  id: 0,
  user_id: undefined,
  node_id: undefined,

  name: '',
  orig_name: '',
  path: '',
  full_path: '',
  url: '',
  size: 0,
  type: undefined,
  mime: '',
};

// for targeted cancellation
export enum UploadSubject {
  Editor = 'editor',
  Comment = 'comment',
  Avatar = 'avatar',
}

export enum UploadTarget {
  Nodes = 'nodes',
  Comments = 'comments',
  Profiles = 'profiles',
  Others = 'other',
}

export enum UploadType {
  Image = 'image',
  Audio = 'audio',
  Video = 'video',
  Document = 'document',
  Other = 'other',
}

export const FILE_MIMES: Record<UploadType, string[]> = {
  [UploadType.Video]: [],
  [UploadType.Image]: [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/svg+xml',
    'image/webp',
    'image/heic',
    'image/heif',
  ],
  [UploadType.Audio]: ['audio/mpeg3', 'audio/mpeg', 'audio/mp3'],
  // Documents are recognised by name, since browsers rarely know their mime.
  [UploadType.Document]: [],
  [UploadType.Other]: [],
};

/** What a comment may carry. */
export const COMMENT_UPLOAD_TYPES = [
  UploadType.Image,
  UploadType.Audio,
  UploadType.Document,
];

/** What everything else may carry. */
export const DEFAULT_UPLOAD_TYPES = [UploadType.Image, UploadType.Audio];

/** `accept` of a document file input. */
export const DOCUMENT_ACCEPT = Object.values(DOCUMENT_FORMATS)
  .map((format) => `.${format}`)
  .join(',');

export const IMAGE_MIME_TYPES = FILE_MIMES.image;
