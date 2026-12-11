/**
 * A SAP user as a person reads them: the name where SAP knows it, the ID
 * where it does not.
 *
 * Two different users reach the register and they answer different questions:
 *
 * - **Created by** — `RESB.USNAM`, who raised the reservation (on a line
 *   raised directly in SAP). Only a repair has one.
 * - **PR raised by** — `EBAN.ERNAM`, who keyed the requisition in. Every line
 *   has one, but on a new purchase it is usually a desk (REP, GINCO, OAR)
 *   rather than a person.
 *
 * The backend names every one of them -- USNAM, and the ERNAM of the PR and of
 * the PO -- from SAP's user master, UserDetailsSet (8-Dec-2026; the
 * reservation extract's NAME_TEXT only for a user that set lacks), in
 * `app/shared/sap_user_names.py`. A user it does not know keeps the ID — a
 * made-up name is worse than a number.
 *
 * Kept apart from Initiative 13's `sap-requester.ts` on purpose, as the two
 * `column-sources.ts` are: these are I08's screens, and a shared helper would
 * make either module a reason to change the other.
 */
export type SapUser = { name: string; sapId: string | null }

export function sapUser(id?: string | null, name?: string | null): SapUser | null {
  const userId = id?.trim() || null
  const userName = name?.trim() || null
  // The ID is dropped when it IS the name: SAP answers NAME_TEXT with the
  // user ID for an account that has no person behind it, and "REP / REP"
  // reads as two facts where there is one.
  if (userName) return { name: userName, sapId: userId && userId !== userName ? userId : null }
  if (userId) return { name: userId, sapId: null }
  return null
}

/**
 * A person as a register cell shows them: the name, and one line beneath it
 * (a SAP user ID, or a signed-in user's e-mail). `null` detail is no line.
 */
export type Person = { name: string; detail: string | null }

type PeopleInput = {
  lineType?: string | null
  declarationSessionId?: string | null
  requestedFor?: string | null
  goodsRecipient?: string | null
  createdByUser?: string | null
  createdByUserEmail?: string | null
  reservedBy?: string | null
  reservedByName?: string | null
}

/**
 * Requester and Created by (user, 7-Dec-2026), as Initiative 13 shows them:
 *
 *                       Requester                     Created by
 *   Through the         the name typed in the         who was signed in when the
 *   assistant           assistant's Requester box     assistant ran; until real
 *                                                     sign-in, the SAP user
 *   Directly in SAP     RESB.WEMPF, exactly as typed  RESB.USNAM, the SAP user
 *
 * A line is "through the assistant" when an assistant session is behind it
 * (`declarationSessionId`). `null` means nothing to show; the cell decides
 * between NA (a new purchase, which no reservation raises) and Not recorded.
 */
export function registerRequester(c: PeopleInput): Person | null {
  const text = (c.declarationSessionId ? c.requestedFor : c.goodsRecipient)?.trim()
  return text ? { name: text, detail: null } : null
}

export function registerCreatedBy(c: PeopleInput): Person | null {
  const signedIn = c.declarationSessionId ? c.createdByUser?.trim() : undefined
  if (signedIn) {
    const email = c.createdByUserEmail?.trim() || null
    return { name: signedIn, detail: email && email !== signedIn ? email : null }
  }
  const sap = sapUser(c.reservedBy, c.reservedByName)
  return sap ? { name: sap.name, detail: sap.sapId } : null
}

/**
 * PR raised by: EBAN.ERNAM, shown as Created by is -- the name from SAP's
 * user master with the ID beneath, or the ID alone where SAP names no such
 * user (a desk such as REP or GINCO, often) (8-Dec-2026).
 */
export function prRaisedBy(raisedBy?: string | null, name?: string | null): Person | null {
  const sap = sapUser(raisedBy, name)
  return sap ? { name: sap.name, detail: sap.sapId } : null
}

/** PO created by: EKKO.ERNAM, by the same rule as PR raised by (8-Dec-2026). */
export const poCreatedBy = prRaisedBy

/**
 * A reservation as the screens show it (8-Dec-2026): RSNUM/RSPOS, or the
 * number alone where the item is not known. `null` with no reservation.
 */
export function reservationLabel(c: { reservation?: string | null; reservationItem?: string | null }): string | null {
  const number = c.reservation?.trim()
  if (!number) return null
  const item = c.reservationItem?.trim()
  return item ? `${number}/${item}` : number
}

/**
 * Raised directly as a PR, with no reservation behind it (user, 8-Dec-2026):
 * a repair raised outside the reservation flow, or a new purchase. Its
 * Reservation, Requester and Created by read **NA** -- nothing can be there.
 * A line WITH a reservation whose field SAP left blank reads Not recorded
 * instead: something could be there and is not.
 */
export function hasNoReservation(c: { reservation?: string | null }): boolean {
  return !c.reservation?.trim()
}

/**
 * Requester on a line WITH a reservation whose goods recipient (RESB.WEMPF)
 * is blank: nobody typed one in SAP (user, 8-Dec-2026). Not "Not recorded",
 * which would read as a gap in the feed.
 */
export const NO_USER_TEXT = "No user text"

export const NO_RESERVATION_TITLE =
  "Raised directly as a PR, with no reservation behind it, so there is nothing to show here. Not a missing value."

/**
 * No requisition behind this line at all -- the same distinction
 * {@link hasNoReservation} draws, one document further along.
 *
 * A framework-order line is released against a contract and never passes
 * through a PR: 1,799 of the 1,946 new-purchase PO lines on the 2-Dec-2026
 * copy, clustered on a handful of 4600* orders. Every repair line has one.
 *
 * It matters because the alternative wording is a lie here. "Not recorded"
 * sends somebody looking for a date SAP is withholding; there is no date
 * because there is no PR. Measured 11-Dec-2026: EBAN carries BADAT on all
 * 12,769 in-scope 80-series rows, 0 missing -- so a line that HAS a PR always
 * has its date, and every blank cell is this case, not a gap in the feed.
 */
export function hasNoPr(c: { repairPR?: { documentNumber: string } }): boolean {
  return !c.repairPR?.documentNumber?.trim()
}

export const NO_PR_TEXT = "No PR"

export const NO_PR_TITLE =
  "Bought without a requisition -- a framework order released against a contract -- so there is no PR and no PR date. Not a missing value."

/**
 * What Days open says on a closed line (7-Dec-2026): not a count, since the
 * line is not open. "Received" where the units came back, "Closed, not
 * received" where SAP closed it with nothing received -- a received line is
 * closed too, so "Closed" alone would not say which (user, 7-Dec-2026). As
 * Expected back says it.
 *
 * Reads `receivedQty`, NOT `qtyUnderRepair` (11-Dec-2026). Outstanding is
 * forced to zero on every closed line now, so the old test made all 9,504 of
 * them read "Received" -- including the 799 SAP shut with nothing received,
 * which is exactly the case this wording exists to name. Received is the
 * number that still tells them apart.
 *
 * A backend older than 11-Dec-2026 sends no `receivedQty`; there the old test
 * is kept, which is what it meant on that backend.
 */
export function closedLineText(c: {
  lineStatus?: string | null
  qtyUnderRepair?: number | null
  receivedQty?: number | null
}): string | null {
  if (c.lineStatus !== "CLOSED") return null
  const received = c.receivedQty ?? (c.qtyUnderRepair === 0 ? 1 : 0)
  return received > 0 ? "Received" : "Closed, not received"
}
