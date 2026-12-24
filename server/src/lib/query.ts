/** Escape user input before using it inside a RegExp for MongoDB search filters. */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Convert an empty string, null or undefined to null; otherwise return the trimmed string. */
export function blankToNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

/** Build a $or search filter across the given fields with a case-insensitive substring match. */
export function searchFilter(search: string | undefined, fields: string[]): Record<string, unknown> | null {
  const term = search?.trim();
  if (!term) return null;
  const regex = new RegExp(escapeRegex(term), 'i');
  return { $or: fields.map((field) => ({ [field]: regex })) };
}
