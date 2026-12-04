/**
 * Upload names and file metadata live in `utf8mb3` columns, which cannot hold
 * characters outside the Basic Multilingual Plane (emoji, most notably); a
 * strict-mode server refuses the whole row. Such characters are dropped.
 */
export const toUtf8mb3 = (value: string): string =>
  value.replace(/[\u{10000}-\u{10FFFF}]/gu, '');

/** {@link toUtf8mb3}, trimmed and cut to `maxLength` characters. */
export const toStoredText = (value: string, maxLength: number): string =>
  toUtf8mb3(value).trim().slice(0, maxLength);
