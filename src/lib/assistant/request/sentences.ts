/**
 * A text's sentences, for showing it as bullets: split after a full stop (or
 * ! ?) and a space before a capital, so "8.33 × 3", "R 2,326.50" and
 * "(Jun 2024 – May 2026): used" stay whole.
 */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter(Boolean)
}
