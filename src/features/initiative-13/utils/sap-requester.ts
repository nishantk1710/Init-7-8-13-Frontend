/**
 * The SAP user who created a reservation, as a person reads it.
 *
 * RESB-USNAM (`createdBy`) is an ID such as `KKUNDERU`. The backend adds the
 * name SAP gives that user (RESB NAME_TEXT, `createdByName`), taken from any
 * reservation the same user created. With a name, the name leads and the ID
 * goes underneath; without one, the ID is all there is.
 *
 * `null` when SAP sent no user at all.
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
