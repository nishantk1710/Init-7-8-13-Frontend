import { describe, expect, it } from "vitest"

import { ownerLabel, ownerView } from "@/features/initiative-13/utils/owner-label"

describe("ownerLabel", () => {
  it("keeps a person's name", () => {
    expect(ownerLabel("VZI_requester")).toBe("VZI_requester")
  })

  it("reads an anonymous system ID as Not given", () => {
    expect(ownerLabel("UNAUTHENTICATED-FRONTEND")).toBe("Not given")
    expect(ownerLabel("UNAUTHENTICATED_LOCAL_USER")).toBe("Not given")
  })

  it("leaves no owner as no owner", () => {
    expect(ownerLabel(null)).toBeNull()
    expect(ownerLabel("")).toBeNull()
  })
})

describe("ownerView", () => {
  const none = { ownerSource: null, ownerName: null, ownerReachable: null }

  it("names a SAP creator by SAP's name, keeping the user ID beside it", () => {
    expect(
      ownerView({ ownerRequesterId: "KKUNDERU", ownerSource: "SAP_CREATOR", ownerName: "Kim Kunderu", ownerReachable: true })
    ).toEqual({
      kind: "owner",
      text: "Kim Kunderu",
      personId: null,
      sapUserId: "KKUNDERU",
      source: "Created the reservation in SAP",
      unreachable: false,
    })
  })

  it("says when the owner can't be notified", () => {
    const view = ownerView({ ownerRequesterId: "Darren", ownerSource: "GOODS_RECIPIENT", ownerName: null, ownerReachable: false })
    expect(view).toMatchObject({ kind: "owner", text: "Darren", sapUserId: null, unreachable: true })
  })

  it("hands an Entra object ID to the name lookup", () => {
    const oid = "11111111-2222-3333-4444-555555555555"
    expect(ownerView({ ...none, ownerRequesterId: oid })).toMatchObject({ personId: oid, unreachable: false })
  })

  it("tells sent-to-HOD apart from not yet resolved", () => {
    expect(ownerView({ ...none, ownerRequesterId: null, ownerSource: "NONE" })).toEqual({ kind: "sentToHod" })
    expect(ownerView({ ...none, ownerRequesterId: null })).toEqual({ kind: "unresolved" })
  })
})
