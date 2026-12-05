import { describe, expect, it } from "vitest"

import type { ApiKpiCard } from "@/features/initiative-7/types/api"

import { isWorkingCapitalKey, KPI_ORDER, kpiValueText, orderedKpis } from "./quarterly-management"

const KEYS = ["working_capital_stock_to_oar", "working_capital_stock_to_oar_potential"] as const

function card(key: string, value: string): ApiKpiCard {
  return { key, title: key, unit: "ZAR", value, status: "AVAILABLE" } as unknown as ApiKpiCard
}

describe("the Stock item to OAR working capital cards", () => {
  it("sit with the other working capital cards, adopted first, then if all eligible were adopted", () => {
    const at = (key: string) => KPI_ORDER.indexOf(key as (typeof KPI_ORDER)[number])
    expect(at(KEYS[0])).toBe(at("working_capital_potential") + 1)
    expect(at(KEYS[1])).toBe(at(KEYS[0]) + 1)
    expect(orderedKpis([card(KEYS[1], "1"), card(KEYS[0], "1")]).map((c) => c.key)).toEqual([...KEYS])
  })

  it("are money, shown the way the other working capital cards are: cash released is a minus", () => {
    for (const key of KEYS) {
      expect(isWorkingCapitalKey(key)).toBe(true)
      const text = kpiValueText(card(key, "500"))
      expect(text).toContain("500")
      expect(text).toMatch(/[−-]/)
    }
  })
})
