/**
 * A mirror's address as stored: http(s) only, trailing slashes dropped, so the
 * same mirror is never listed twice. Null when it is not one.
 */
export const normaliseAddress = (raw: string): string | null => {
  try {
    const url = new URL(raw.trim());

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }

    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
};
