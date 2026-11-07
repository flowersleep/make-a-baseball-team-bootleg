/** Validation depends only on this immutable ISO string, never on a league or mutable calendar.
 * Keep the cache bounded when loading saves spanning many fictional years. */
const validDates = new Set<string>();
export function validProfileCivilDate(value: string): boolean {
  if (validDates.has(value)) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value) return false;
  if (validDates.size >= 16_384) validDates.clear();
  validDates.add(value);
  return true;
}
