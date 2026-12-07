import { describe, expect, it } from "vitest"

import { sapRequester } from "./sap-requester"

describe("sapRequester", () => {
  it("leads with SAP's name and keeps the user ID underneath", () => {
    expect(sapRequester({ createdBy: "KKUNDERU", createdByName: "K Kunderu" })).toEqual({
      name: "K Kunderu",
      sapId: "KKUNDERU",
    })
  })

  it("shows the ID alone when SAP sends no name for the user", () => {
    expect(sapRequester({ createdBy: "5121286", createdByName: null })).toEqual({ name: "5121286", sapId: null })
    expect(sapRequester({ createdBy: " 5121286 ", createdByName: "  " })).toEqual({ name: "5121286", sapId: null })
  })

  it("does not repeat an ID that is the same as the name", () => {
    expect(sapRequester({ createdBy: "OAR", createdByName: "OAR" })).toEqual({ name: "OAR", sapId: null })
  })

  it("is null when SAP sent no user", () => {
    expect(sapRequester({})).toBeNull()
    expect(sapRequester({ createdBy: "", createdByName: null })).toBeNull()
  })
})
