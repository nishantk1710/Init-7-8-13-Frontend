// Display helpers for the Adoption Tracking page's values and Value change. No business rule lives here: whether a
// field is adopted or moved towards the recommendation (directional, no tolerance band) is decided by the backend
// (`matched` / `toward` on each field); these only turn those verdicts and the backend's figures into labels.

import type { AdoptionFieldLine } from "@/features/initiative-7/services/i7-api"

/** How a Value change figure reads. The backend's sign: positive releases working capital (the value goes down),
 * negative ties more up. `amount` is absolute -- the arrow carries the direction. `null` input: no figure. */
export type ValueChangeKind =
  | { kind: "none" }
  | { kind: "released" | "tied-up" | "unchanged"; amount: number }

export function valueChangeKind(figure: number | null): ValueChangeKind {
  if (figure === null) return { kind: "none" }
  if (figure > 0) return { kind: "released", amount: figure }
  if (figure < 0) return { kind: "tied-up", amount: -figure }
  return { kind: "unchanged", amount: 0 }
}

export type FieldResultTone = "success" | "warning" | "danger" | "default"

/** What one field's check says, in words, from the backend's verdicts. */
export function fieldResult(field: AdoptionFieldLine): { label: string; tone: FieldResultTone } {
  if (field.matched === null) return { label: "No SAP value yet", tone: "default" }
  if (field.matched) return { label: "As approved", tone: "success" }
  if (field.toward) {
    return { label: field.direction === "down" ? "Decreased, not to the approved value" : "Increased, not to the approved value", tone: "warning" }
  }
  if (field.before !== null && field.now === field.before) return { label: "Not changed", tone: "danger" }
  if (field.direction) return { label: "Moved the other way", tone: "danger" }
  return { label: "Not as approved", tone: "danger" }
}
