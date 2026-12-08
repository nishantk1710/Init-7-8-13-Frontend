// Display helpers for the Criticality page. Pure, so they are tested without rendering.

import type { CriticalityTier } from "@/features/initiative-7/types/criticality"

/**
 * The tiers the page offers as tiles and as a filter. DORMANT and CAPITAL are left out: at the platform's plants
 * (1300, 1500) MARC holds no active material with either -- Capital (K) occurs only at 2000 / 3000, and every
 * Dormant (D) row at 1300 / 1500 is flagged for deletion (checked against n_marc, 8 Dec 2026). The wire type keeps
 * all seven, so a row SAP does mark D or K still gets its badge in the table.
 */
export const SHOWN_TIERS = [
  "CRITICAL",
  "IMPACT",
  "INSURANCE",
  "NORMAL",
  "OBSOLETE",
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
