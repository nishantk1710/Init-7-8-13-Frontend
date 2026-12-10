/** A calendar day in South African time, as `YYYY-MM-DD`. */
function saDay(at: Date): string {
  return at.toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" })
}

/**
 * Whether a saved summary report was generated on an earlier day than today,
 * both read in South African time (user, 10 Dec 2026). Such a report -- opened
 * from a shared link -- is shown with a note saying when it was made, so its
 * figures are not taken for today's. An unreadable timestamp counts as earlier.
 */
export function generatedBeforeToday(generatedAt: string, now: Date = new Date()): boolean {
  const generated = new Date(generatedAt)
  if (Number.isNaN(generated.getTime())) return true
  return saDay(generated) < saDay(now)
}
