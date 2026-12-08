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
 * The backend names USNAM from a map built from the reservation extract
 * (`app/shared/sap_user_names.py`); a user it does not know keeps the ID — a
 * made-up name is worse than a number. ERNAM is shown as the code alone since
 * 7-Dec-2026: that map knew a PR user only if they had also raised a
 * reservation, and SAP is to send ERNAM's own name.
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
 * PR raised by: EBAN.ERNAM exactly as SAP holds it, a code with no name
 * (user, 7-Dec-2026). SAP is to send ERNAM's own name; until then a name
 * borrowed from the reservation extract would cover only some users.
 */
export function prRaisedBy(raisedBy?: string | null): Person | null {
  const id = raisedBy?.trim()
  return id ? { name: id, detail: null } : null
}

/**
 * PO created by: EKKO.ERNAM exactly as SAP holds it, a code with no name --
 * the same rule as PR raised by (8-Dec-2026).
 */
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

export const NO_RESERVATION_TITLE =
  "Raised directly as a PR, with no reservation behind it, so there is nothing to show here. Not a missing value."

/**
 * What Days open says on a closed line (7-Dec-2026): not a count, since the
 * line is not open. "Received" where the units came back, "Closed, not
 * received" where SAP closed it with nothing received -- a received line is
 * closed too, so "Closed" alone would not say which (user, 7-Dec-2026). As
 * Expected back says it.
 */
export function closedLineText(c: { lineStatus?: string | null; qtyUnderRepair?: number | null }): string | null {
  if (c.lineStatus !== "CLOSED") return null
  return c.qtyUnderRepair === 0 ? "Received" : "Closed, not received"
}
