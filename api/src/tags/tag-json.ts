/** Reads a string field from a tag's jsonb data; null when missing or not a string. */
export const jsonString = (data: unknown, key: string): string | null => {
  if (typeof data === 'object' && data !== null && key in data) {
    const v = (data as Record<string, unknown>)[key];
    return typeof v === 'string' ? v : null;
  }
  return null;
};
