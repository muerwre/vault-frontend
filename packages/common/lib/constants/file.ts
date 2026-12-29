/**
 * File types. The column enum is wider than what the uploader produces, so every
 * member must be accepted.
 */
export const FILE_TYPES = {
  IMAGE: 'image',
  TEXT: 'text',
  AUDIO: 'audio',
  VIDEO: 'video',
  DOCUMENT: 'document',
} as const;

export type FileType = (typeof FILE_TYPES)[keyof typeof FILE_TYPES];

/** Column enum member order for `file.type`. */
export const FILE_TYPE_ENUM_ORDER: readonly FileType[] = [
  FILE_TYPES.IMAGE,
  FILE_TYPES.TEXT,
  FILE_TYPES.AUDIO,
  FILE_TYPES.VIDEO,
  FILE_TYPES.DOCUMENT,
];

export const IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/svg+xml',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;

export const AUDIO_MIMES = ['audio/mp3', 'audio/mpeg', 'audio/mpeg3'] as const;

/**
 * Document formats, keyed by the extension a file must end with. A document is
 * recognised by its name and then verified by its contents; the mime a client
 * sends is ignored, since browsers rarely know these types.
 */
export const DOCUMENT_FORMATS = {
  TXT: 'txt',
  FB2: 'fb2',
  FB2_ZIP: 'fb2.zip',
  EPUB: 'epub',
} as const;

export type DocumentFormat =
  (typeof DOCUMENT_FORMATS)[keyof typeof DOCUMENT_FORMATS];

/** The mime a stored document is recorded with. */
export const DOCUMENT_MIMES: Record<DocumentFormat, string> = {
  [DOCUMENT_FORMATS.TXT]: 'text/plain',
  [DOCUMENT_FORMATS.FB2]: 'application/x-fictionbook+xml',
  [DOCUMENT_FORMATS.FB2_ZIP]: 'application/x-zip-compressed-fb2',
  [DOCUMENT_FORMATS.EPUB]: 'application/epub+zip',
};

/**
 * The document format a file name declares, or null. Longer extensions are tried
 * first, so `.fb2.zip` is never mistaken for some other `.zip`.
 */
export const documentFormatOf = (name: string): DocumentFormat | null => {
  const lower = name.toLowerCase();

  return (
    Object.values(DOCUMENT_FORMATS)
      .slice()
      .sort((a, b) => b.length - a.length)
      .find((format) => lower.endsWith(`.${format}`)) ?? null
  );
};

/** Characters an image's description may have. */
export const MAX_IMAGE_DESCRIPTION_LENGTH = 64;

/** Where an upload is filed (`file.target`). */
export const UPLOAD_TARGETS = {
  NODES: 'nodes',
  COMMENTS: 'comments',
  PROFILES: 'profiles',
  OTHER: 'other',
} as const;

export type UploadTarget = (typeof UPLOAD_TARGETS)[keyof typeof UPLOAD_TARGETS];

/**
 * `file.target` of a local copy of an external item. Never a valid upload
 * target, so it is kept apart from {@link UPLOAD_TARGETS}.
 */
export const EXTERNAL_MEDIA_TARGET = 'external';

export type FileTarget = UploadTarget | typeof EXTERNAL_MEDIA_TARGET;

/**
 * Image presets served from `cache/<preset>/<src>`. Width-only presets scale
 * proportionally; the rest crop to the given box. SVG is passed through
 * untouched for every preset.
 */
export const IMAGE_PRESETS = {
  '1600': { width: 1600 },
  '1200': { width: 1200 },
  '900': { width: 900 },
  '600': { width: 600 },
  '300': { width: 300 },
  avatar: { width: 72, height: 72, crop: true },
  cover: { width: 400, height: 400, crop: true },
  small_hero: { width: 800, height: 300, crop: true },
  /** Legacy alias of `small_hero`; both spellings are live in stored URLs. */
  smallhero: { width: 800, height: 300, crop: true },
  flow_square: { width: 400, height: 400, crop: true },
  flow_vertical: { width: 350, height: 700, crop: true },
  flow_horizontal: { width: 700, height: 350, crop: true },
} as const;

export type ImagePreset = keyof typeof IMAGE_PRESETS;
