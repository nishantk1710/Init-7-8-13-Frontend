import { formatQuantity } from "@/lib/utils"

type Quantity = number | string | null | undefined

/**
 * The unit to draw beside a quantity (user, 9 Dec 2026): the material's base
 * unit (MARA-MEINS) -- but none on a zero, which reads "0", and none when SAP
 * holds no unit for the material.
 */
export function unitFor(value: Quantity, unit: string | null | undefined): string | null {
  const u = unit?.trim()
  if (!u) return null
  const n = typeof value === "number" ? value : Number(value)
  if (value === null || value === undefined || value === "" || n === 0) return null
  return u
}

/** A quantity with its unit, as text: "4 EA", "0", "" when there is no quantity. */
export function quantityText(value: Quantity, unit: string | null | undefined): string {
  const number = formatQuantity(value)
  const shown = unitFor(value, unit)
  return number && shown ? `${number} ${shown}` : number
}
