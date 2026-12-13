import { describe, expect, it } from "vitest"

import { openPoLinesOf } from "@/lib/assistant/open-po-lines"

describe("openPoLinesOf", () => {
  it("reads each kept PO line in words", () => {
    const views = openPoLinesOf({
      flow: "i13",
      openPoLines: [
        {
          poNumber: "4500000012",
          poItem: "00010",
          prNumber: "10001",
          orderedQuantity: "8.000",
          receivedQuantity: "3",
          openQuantity: "5",
          poCreatedOn: "2026-07-01",
          poCreatedBy: "KKUNDERU",
        },
      ],
    })
    expect(views).toEqual([
      {
        key: "4500000012-10-0",
        reference: "4500000012 / 10",
        pr: "10001",
        ordered: "8",
        received: "3",
        open: "5",
        created: "01 Jul 2026",
        createdBy: "KKUNDERU",
      },
    ])
  })

  it("shows a dash for what the record does not hold", () => {
    const [view] = openPoLinesOf({
      openPoLines: [{ poNumber: "4500000013", poItem: null, openQuantity: "2" }],
    })!
    expect(view.reference).toBe("4500000013")
    expect(view.pr).toBe("—")
    expect(view.created).toBe("—")
    expect(view.createdBy).toBe("—")
  })

  it("tells an empty list from a session that kept none", () => {
    expect(openPoLinesOf({ openPoLines: [] })).toEqual([])
    expect(openPoLinesOf({ flow: "i13" })).toBeNull()
    expect(openPoLinesOf(null)).toBeNull()
  })
})
