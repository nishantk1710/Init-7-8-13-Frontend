import { describe, expect, it } from "vitest"

import { reservationCreatedBy, reservationRequester, sapRequester } from "./sap-requester"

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

describe("reservationRequester", () => {
  it("an assistant reservation: the name typed in its Requester box, never WEMPF", () => {
    expect(
      reservationRequester({ sessionId: "S1", requesterName: " Leon Boyce ", goodsRecipient: "Test" })
    ).toEqual({ kind: "assistant", text: "Leon Boyce" })
    expect(reservationRequester({ sessionId: "S1", requesterName: null, goodsRecipient: "Amelia" })).toMatchObject({
      kind: "none",
      text: "Not given",
    })
  })

  it("a Non-AI reservation: SAP's goods recipient (RESB-WEMPF) exactly as typed", () => {
    expect(reservationRequester({ goodsRecipient: " PLANT FITTER " })).toEqual({ kind: "sap", text: "PLANT FITTER" })
    expect(reservationRequester({ goodsRecipient: "MII_USER_BMM" })).toEqual({ kind: "sap", text: "MII_USER_BMM" })
    expect(reservationRequester({ goodsRecipient: "  " })).toMatchObject({ kind: "none", text: "No user text" })
    expect(reservationRequester({})).toMatchObject({ kind: "none", text: "No user text" })
  })
})

describe("reservationCreatedBy", () => {
  const sap = { createdBy: "KKUNDERU", createdByName: "Krishnapradeep Kunderu" }

  it("an assistant reservation: whoever was signed in, with their e-mail underneath", () => {
    expect(
      reservationCreatedBy({ sessionId: "S1", createdByUser: "Mike Smith", createdByUserEmail: "mike@example.com", ...sap })
    ).toEqual({ kind: "signedIn", name: "Mike Smith", detail: "mike@example.com" })
  })

  it("falls back to the SAP user until there is a real sign-in", () => {
    expect(reservationCreatedBy({ sessionId: "S1", createdByUser: null, ...sap })).toEqual({
      kind: "sap",
      name: "Krishnapradeep Kunderu",
      detail: "KKUNDERU",
    })
  })

  it("a Non-AI reservation is always the SAP user, and null when SAP sent none", () => {
    expect(reservationCreatedBy({ createdByUser: "Mike Smith", ...sap })).toMatchObject({ kind: "sap", name: "Krishnapradeep Kunderu" })
    expect(reservationCreatedBy({})).toBeNull()
  })
})
