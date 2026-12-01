/** "1 chord", "2 chords", "0 chords". Pass the plural when it is not the singular plus "s" ("1 match", "2 matches"). */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** Ends a sentence with a full stop unless it already ends with one (or with "?" or "!"). Empty stays empty. */
export function sentence(text: string): string {
  const trimmed = text.trim();
  return !trimmed || /[.?!]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}
