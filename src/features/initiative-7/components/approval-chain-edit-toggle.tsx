"use client"

import { useState } from "react"
import { PencilIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ApprovalChainEditor } from "@/features/initiative-7/components/approval-chain-editor"
import { getLastSavedChain, type ApprovalChainKind } from "@/features/initiative-7/services/approval-chain-api"
import { useRoles } from "@/hooks/use-roles"
import { ROLES } from "@/lib/auth/roles"

const CHAIN_ROLES: Record<ApprovalChainKind, readonly string[]> = {
  oar: ["Inventory Controller", "Engineering Head", "Plant Head", "Commercial Head"],
  stock: ["End User", "Engineering Manager", "Commercial Manager", "Warehouse Supervisor"],
}

/** Which configurable chain a route belongs to (every role from one chain's four), or null when it is neither. */
export function chainKindOf(route: readonly string[]): ApprovalChainKind | null {
  if (route.length === 0) return null
  for (const kind of ["oar", "stock"] as const) {
    if (route.every((role) => CHAIN_ROLES[kind].includes(role))) return kind
  }
  return null
}

/**
 * "Edit approvers" for an admin, in the Approval workflow card. While editing it replaces `children` (the read-only
 * steps) with the editor. Renders just `children` for anyone else.
 */
export function ApprovalChainEditToggle({
  route,
  children,
}: {
  route: readonly string[]
  /** Draws the steps for the route it is given: the saved chain once one has been saved, else the item's own. */
  children: (route: readonly string[]) => React.ReactNode
}) {
  const { hasRole } = useRoles()
  const [editing, setEditing] = useState(false)
  const kind = chainKindOf(route)
  const saved = kind ? getLastSavedChain(kind) : null
  const shown = saved ?? route

  if (!hasRole(ROLES.ADMIN) || !kind) return <>{children(shown)}</>
  if (editing) return <ApprovalChainEditor kind={kind} onClose={() => setEditing(false)} />
  return (
    <>
      {children(shown)}
      <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
        <PencilIcon /> Edit approvers
      </Button>
    </>
  )
}
