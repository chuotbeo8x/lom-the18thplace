/**
 * Allow only safe HTTPS URLs or same-origin root-relative paths for user-supplied
 * image fields (cover images, avatars). Rejects javascript:, data:, http:,
 * backslashes, protocol-relative URLs, and malformed paths.
 */
export function sanitizeImageUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed || trimmed.includes('\\') || /[\x00-\x1f\x7f]/.test(trimmed)) {
    return undefined;
  }
  try {
    const parsed = new URL(trimmed, 'https://placeholder.invalid');
    if (trimmed.startsWith('/')) {
      if (trimmed.startsWith('//') || parsed.origin !== 'https://placeholder.invalid') {
        return undefined;
      }
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
    if (parsed.protocol === 'https:' && parsed.origin !== 'https://placeholder.invalid') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}
