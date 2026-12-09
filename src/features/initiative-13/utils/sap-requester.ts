/**
 * Requester and Created by on the Reservations tab (user, 9 Dec 2026):
 *
 *                  Requester                         Created by
 *   Assistant      the name typed in its Requester   RESB-USNAM, the SAP user who
 *                  box (who the part is for)         created it (and typed the
 *                                                    session ID into its item text)
 *   Non-AI         RESB-WEMPF, as typed in SAP       RESB-USNAM, the SAP user
 *
 * Created by is named from SAP's user master (UserDetailsSet) by the backend.
 */

/**
 * The SAP user who created a reservation, as a person reads it.
 *
 * RESB-USNAM (`createdBy`) is an ID such as `KKUNDERU`. The backend adds the
 * name SAP gives that user (`createdByName`): SAP's user master
 * (UserDetailsSet), else the NAME_TEXT on any reservation the same user created. With a name, the name leads and the ID
 * goes underneath; without one, the ID is all there is.
 *
 * `null` when SAP sent no user at all (a reservation made through the MII
 * interface, or one SAP generated itself).
 */
export function sapRequester(row: {
  createdBy?: string | null
  createdByName?: string | null
}): { name: string; sapId: string | null } | null {
  const id = row.createdBy?.trim() || null
  const name = row.createdByName?.trim() || null
  if (name) return { name, sapId: id && id !== name ? id : null }
  if (id) return { name: id, sapId: null }
  return null
}

export type ReservationCreatedBy = {
  kind: "sap"
  name: string
  /** The line underneath: the SAP user ID, when SAP's user master names the user. */
  detail: string | null
}

/**
 * Created by, for every reservation (user, 9 Dec 2026): the SAP user who
 * created it (RESB-USNAM), by the name SAP's user master (UserDetailsSet) gives
 * them, with the ID underneath. For an assistant reservation that is whoever
 * keyed it into SAP with the session ID in its item text -- not who was signed
 * in to Spares AI. `null` when SAP sent no user.
 */
export function reservationCreatedBy(row: {
  createdBy?: string | null
  createdByName?: string | null
}): ReservationCreatedBy | null {
  const sap = sapRequester(row)
  return sap ? { kind: "sap", name: sap.name, detail: sap.sapId } : null
}

export type ReservationRequester =
  | { kind: "assistant"; text: string }
  | { kind: "sap"; text: string }
  | { kind: "none"; text: string; hint: string }

/**
 * Who the part is for.
 *
 *   - Made through the assistant: the name typed in its Requester box, or
 *     Not given.
 *   - Raised directly in SAP (Non-AI): RESB-WEMPF exactly as typed, or Not
 *     recorded. It is free text: a name, a user ID, a role (PLANT FITTER), a
 *     place (45L Store) or an interface user (MII_USER_BMM).
 */
export function reservationRequester(row: {
  sessionId?: string | null
  requesterName?: string | null
  goodsRecipient?: string | null
}): ReservationRequester {
  if (row.sessionId) {
    const typed = row.requesterName?.trim()
    if (typed) return { kind: "assistant", text: typed }
    return {
      kind: "none",
      text: "Not given",
      hint: "Made through the assistant, but no name was typed in its Requester box.",
    }
  }
  const recipient = row.goodsRecipient?.trim()
  if (recipient) return { kind: "sap", text: recipient }
  // "No user text", not "Not recorded" (user, 8 Dec 2026): the field is
  // free text nobody typed, not a value the feed lost.
  return {
    kind: "none",
    text: "No user text",
    hint: "Raised directly in SAP (Non-AI). SAP's goods recipient (RESB-WEMPF) is blank on this reservation.",
  }
}
