export interface RehearsalRange { id: string; name: string; start: number; end: number }
export const MIN_REHEARSAL_SECONDS = 0.5;
export const MAX_REHEARSAL_RANGES = 24;

export function rehearsalRanges(raw: unknown, length: number): RehearsalRange[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.filter((range): range is RehearsalRange => {
    if (!range || typeof range.id !== "string" || !range.id || seen.has(range.id)
      || typeof range.name !== "string" || !range.name.trim() || range.name.length > 48
      || !Number.isFinite(range.start) || !Number.isFinite(range.end)
      || range.start < 0 || range.end > length || range.end - range.start < MIN_REHEARSAL_SECONDS) return false;
    seen.add(range.id);
    return true;
  }).slice(0, MAX_REHEARSAL_RANGES);
}
