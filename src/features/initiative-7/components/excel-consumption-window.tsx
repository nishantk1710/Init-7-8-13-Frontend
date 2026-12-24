"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/** The windows the Excel's Consumption column can cover, in months. 12 is the table's own. */
export const EXCEL_CONSUMPTION_MONTHS = [6, 12, 24] as const
export type ExcelConsumptionMonths = (typeof EXCEL_CONSUMPTION_MONTHS)[number]
export const DEFAULT_EXCEL_CONSUMPTION_MONTHS: ExcelConsumptionMonths = 12

const label = (months: number) => `Consumption: ${months} months`

/** Picks the window of the Consumption column in the Excel the Export button downloads (6, 12 or 24 months). The
 * table on the page always shows 12; this only changes the file. */
export function ExcelConsumptionWindow({
  value,
  onChange,
  disabled,
}: {
  value: ExcelConsumptionMonths
  onChange: (months: ExcelConsumptionMonths) => void
  disabled?: boolean
}) {
  return (
    <Select
      value={String(value)}
      onValueChange={(next) => onChange(Number(next ?? DEFAULT_EXCEL_CONSUMPTION_MONTHS) as ExcelConsumptionMonths)}
      disabled={disabled}
    >
      <SelectTrigger
        className="h-8 w-48 shrink-0 grow-0"
        aria-label="Consumption window of the Excel export"
        title="How many months the Consumption column of the Excel export covers"
      >
        <SelectValue>{(v: string) => label(Number(v))}</SelectValue>
      </SelectTrigger>
      <SelectContent className="blue-scope">
        {EXCEL_CONSUMPTION_MONTHS.map((months) => (
          <SelectItem key={months} value={String(months)}>
            {label(months)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
