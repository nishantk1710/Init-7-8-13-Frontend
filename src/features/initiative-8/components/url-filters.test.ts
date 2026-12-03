/**
 * What a filter dropdown writes to the URL.
 *
 * One rule, and one bug it exists to stop coming back: a filter may have a
 * real option whose value is the word "all", and that must not be mistaken
 * for "no filter".
 */
import { describe, expect, it } from "vitest"

import { filterValueFor } from "@/features/initiative-8/components/url-filters"

describe("what a dropdown writes to the URL", () => {
  it("writes nothing for the no-filter entry", () => {
    expect(filterValueFor("__none__")).toBe("")
  })

  it("writes nothing when the choice IS the default the backend already applies", () => {
    // lineStatus=open is the register's default, so saying it changes nothing
    // and only lengthens the link.
    expect(filterValueFor("open", "open")).toBe("")
  })

  it("keeps a real option called 'all'", () => {
    // The register's line-status filter. Dropped, the backend falls back to
    // open and the screen shows open lines under a filter that says All
    // (2-Dec-2026).
    expect(filterValueFor("all", "open")).toBe("all")
  })

  it("keeps every other value", () => {
    expect(filterValueFor("closed", "open")).toBe("closed")
    expect(filterValueFor("1300")).toBe("1300")
  })
})
