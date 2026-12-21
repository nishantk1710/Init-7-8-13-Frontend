/**
 * Ageing of stock received but not issued (user review, Dec 2026, observation 17).
 * The backend's bands (`app/initiatives/i13/grni_ageing.py`): months since the
 * line's last goods receipt. A line is outstanding once it is past its due date --
 * its consumption plan's next issue date, else 3 months after receipt.
 */

import { GRNI_AGE_BANDS, type GrniAgeBand } from "@/lib/api/i13-types"

export const GRNI_AGE_BAND_LABELS: Record<GrniAgeBand, string> = {
  UP_TO_3M: "Up to 3 months",
  "3_TO_6M": "3–6 months",
  "6_TO_12M": "6–12 months",
  OVER_12M: "Over 12 months",
}

/** The bands the filter offers: the user review's three ageing categories (up to
 * 3, 3-6 and 6-12 months). Over 12 months is still labelled on its rows. */
export const GRNI_AGE_FILTER_BANDS: readonly GrniAgeBand[] = ["UP_TO_3M", "3_TO_6M", "6_TO_12M"]

/** A band from the URL, or undefined for anything else. */
export function grniAgeBand(value: string | null | undefined): GrniAgeBand | undefined {
  return GRNI_AGE_BANDS.find((band) => band === value)
}
