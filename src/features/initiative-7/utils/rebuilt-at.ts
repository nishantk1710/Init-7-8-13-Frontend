// How the Inventory Planning page says when the results were last rebuilt.
//
// The backend sends one UTC timestamp. The page shows it in South Africa time with am/pm
// ("23 Nov 2026, 08:04 pm"), and the tooltip gives the same moment in UTC.

export interface RebuiltAtText {
  /** "23 Nov 2026, 08:04 pm" -- what the badge shows. */
  label: string
  /** "Rebuilt 23 Nov 2026, 18:04 UTC" -- the tooltip. */
  title: string
}

/** ``twelveHour`` gives "11:54 am"; otherwise the 24-hour "11:54" (used for the UTC tooltip). */
function format(date: Date, timeZone: string | undefined, twelveHour: boolean): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: twelveHour,
    timeZone,
  }).format(date)
}

/** The site's time zone: South Africa (SAST, UTC+2, no daylight saving), whatever the viewer's own zone is. */
export const DEFAULT_TIME_ZONE = "Africa/Johannesburg"

/** The badge text for a backend timestamp, or ``null`` when there is none or it is not a date -- the badge is
 * then left out rather than showing a made-up time. ``timeZone`` is for tests; omitted, it is South Africa's. */
export function formatRebuiltAt(
  iso: string | null | undefined,
  timeZone: string = DEFAULT_TIME_ZONE,
): RebuiltAtText | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return {
    label: format(date, timeZone, true),
    title: `Rebuilt ${format(date, "UTC", false)} UTC`,
  }
}
