// Display helpers for the Criticality page. Pure, so they are tested without rendering.

import type { CriticalityTier } from "@/features/initiative-7/types/criticality"

/**
 * The tiers the page offers as tiles and as a filter: all seven. DORMANT and CAPITAL are shown too (business
 * decision, Dec 2026), even though at the platform's plants (1300, 1500) they are usually 0 -- Capital (K) occurs
 * mostly at 2000 / 3000, and Dormant (D) rows at 1300 / 1500 are flagged for deletion. A 0 card is a real count.
 */
export const SHOWN_TIERS = [
  "CRITICAL",
  "IMPACT",
  "INSURANCE",
  "NORMAL",
  "OBSOLETE",
  "DORMANT",
  "CAPITAL",
] as const satisfies readonly CriticalityTier[]

export const TIER_LABEL: Record<CriticalityTier, string> = {
  CRITICAL: "Critical",
  IMPACT: "Impact",
  INSURANCE: "Insurance",
  NORMAL: "Normal",
  DORMANT: "Dormant",
  CAPITAL: "Capital",
  OBSOLETE: "Obsolete",
}

/** One distinct colour per tier, from the theme's tokens (no hard-coded hex). */
export const TIER_CLASSES: Record<CriticalityTier, string> = {
  CRITICAL: "bg-destructive/10 text-destructive",
  IMPACT: "bg-warning/15 text-warning",
  INSURANCE: "bg-chart-1/15 text-chart-1",
  NORMAL: "bg-success/15 text-success",
  DORMANT: "bg-chart-5/15 text-chart-5",
  CAPITAL: "bg-chart-2/15 text-chart-2",
  OBSOLETE: "bg-muted text-muted-foreground",
}

export const UNRECOGNISED_CLASSES = "border border-dashed border-border text-muted-foreground"

export const PLANT_OPTIONS = [
  { value: "1300", label: "Black Mountain (1300)" },
  { value: "1500", label: "Gamsberg (1500)" },
] as const

export const SEARCH_DEBOUNCE_MS = 300
