import type { Recommendation, StockParameters } from "@/features/initiative-7/types/inventory"
import { stockFigure } from "@/features/initiative-7/utils/stock-figure"

// Whether a safety stock recommendation is shown follows the data, not a flag: only a recommendation that
// carries a safety stock (an older one, or one made while safety stock is switched on in the backend) shows
// it. A missing one (`null`) is never shown as 0, and the current SAP safety stock alone is not a recommendation.

/** True when the recommended values carry a safety stock (a real 0 counts: it is a value). */
export function hasRecommendedSafetyStock(recommended: Pick<StockParameters, "safetyStock">): boolean {
  return recommended.safetyStock != null
}

/** An OAR to Stock item row. Safety stock is never recommended for one (business decision, Dec 2026, whatever the sizing
 * method): the data keeps its 0, but nothing about it is shown or adjusted. */
export function isOarRecommendation(rec: Pick<Recommendation, "isOar">): boolean {
  return rec.isOar === true
}

/** True when this recommendation carries a recommended safety stock. Honours `present` (what the backend really
 * sent) as well as the value, so a row mapped before safety stock could be null still reads as "none". An OAR row never does. */
export function recHasRecommendedSafetyStock(rec: Recommendation): boolean {
  if (isOarRecommendation(rec)) return false
  return stockFigure(rec, "recommended", "safetyStock") !== null
}

/** The recommended values as the screens show and adjust them: for an OAR row the safety stock is left out (`null`), so no
 * card, no table cell and no adjust input is offered for it. A stock-item row is returned as it is. */
export function recommendedForDisplay(rec: Recommendation): StockParameters {
  return isOarRecommendation(rec) ? { ...rec.recommended, safetyStock: null } : rec.recommended
}

/** True when at least one of the recommendations carries a safety stock -- the test for showing a safety stock
 * column in a table: a column with nothing in it for every row is left out. */
export function anyRecommendedSafetyStock(recs: readonly Recommendation[]): boolean {
  return recs.some(recHasRecommendedSafetyStock)
}

/** "650" for a figure, "—" for none -- never "0" for a missing one. */
export function safetyStockText(value: number | null | undefined): string {
  return value == null ? "—" : String(value)
}
