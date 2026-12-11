import { isEntraObjectId } from "@/lib/api/people"
import type { ActException, OwnerSource } from "@/lib/api/i13-types"

/**
 * An exception's owner as a person's name.
 *
 * With login off (non-prod), a session started without anybody typed in the
 * assistant's Requester box is saved under an anonymous system ID
 * (`UNAUTHENTICATED_LOCAL_USER`, `UNAUTHENTICATED-FRONTEND`). That is nobody's
 * name, so it reads "Not given" -- the same rule the I8 screens apply.
 * `null` (no owner at all) stays `null`: the board says "Unresolved" for it.
 */
export function ownerLabel(ownerId: string | null | undefined): string | null {
  if (!ownerId) return null
  return ownerId.toUpperCase().startsWith("UNAUTHENTICATED") ? "Not given" : ownerId
}

/** Where an exception's owner came from, as the Exceptions screen says it (11 Dec 2026). */
export const OWNER_SOURCE_LABEL: Record<OwnerSource, string> = {
  SAP_CREATOR: "Created the reservation in SAP",
  ASSISTANT: "Requester in the assistant",
  GOODS_RECIPIENT: "Goods recipient in SAP",
  NONE: "No owner in SAP",
}

export const SENT_TO_HOD_LABEL = "No owner in SAP, sent to HOD"
export const UNREACHABLE_LABEL = "Can't be notified"
export const UNREACHABLE_HINT =
  "No notification reaches this person: nobody has signed in to the app with the e-mail SAP holds for them. " +
  "Ask them to sign in once, or ask the platform team to map them."

export type OwnerView =
  /** Nobody owns it and it went straight to the plant's HOD. */
  | { kind: "sentToHod" }
  /** Nobody owns it yet (from before 11 Dec 2026, or a plant with no HOD). */
  | { kind: "unresolved" }
  | {
      kind: "owner"
      /** What to show: SAP's name, the label for an anonymous ID, or the ID itself. */
      text: string
      /** An Entra object ID, for the screen to look the person's name up. */
      personId: string | null
      /** The SAP user ID beside a SAP name, so the two can be matched in SAP. */
      sapUserId: string | null
      source: string | null
      unreachable: boolean
    }

/** An exception's owner, as one value the board and the export both read. */
export function ownerView(exception: Pick<
  ActException,
  "ownerRequesterId" | "ownerSource" | "ownerName" | "ownerReachable"
>): OwnerView {
  const id = exception.ownerRequesterId
  if (!id) return exception.ownerSource === "NONE" ? { kind: "sentToHod" } : { kind: "unresolved" }
  const name = exception.ownerName?.trim() || null
  return {
    kind: "owner",
    text: name ?? ownerLabel(id) ?? id,
    personId: isEntraObjectId(id) ? id : null,
    sapUserId: name ? id : null,
    source: exception.ownerSource ? OWNER_SOURCE_LABEL[exception.ownerSource] : null,
    unreachable: exception.ownerReachable === false,
  }
}
