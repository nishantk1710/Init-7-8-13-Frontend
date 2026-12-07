/**
 * A SAP user as a person reads them: the name where SAP knows it, the ID
 * where it does not.
 *
 * Two different users reach the register and they answer different questions:
 *
 * - **Requested by** — `RESB.USNAM`, who raised the reservation, and so the
 *   person who wanted the unit off the machine. Only a repair has one.
 * - **PR raised by** — `EBAN.ERNAM`, who keyed the requisition in. Every line
 *   has one, but on a new purchase it is usually a desk (REP, GINCO, OAR)
 *   rather than a person.
 *
 * The backend resolves both through one map built from the reservation
 * extract (`app/shared/sap_user_names.py`). That map knows every user who has
 * created a reservation, so it covers USNAM well and ERNAM only where the
 * same person also raised one. A user it does not know keeps the ID — a
 * made-up name is worse than a number, the rule the department list keeps.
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
