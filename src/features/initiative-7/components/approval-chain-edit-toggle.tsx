"use client"

import { useState } from "react"
import { PencilIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ApprovalChainEditor } from "@/features/initiative-7/components/approval-chain-editor"
import { getLastSavedChain } from "@/features/initiative-7/services/approval-chain-api"
import { useRoles } from "@/hooks/use-roles"
import { ROLES } from "@/lib/auth/roles"

const OAR_ROLES = ["Inventory Controller", "Engineering Head", "Plant Head", "Commercial Head"]

/** True for a route made only of the four configurable OAR approvers (the ROP/Max chain is not configurable). */
export function isConfigurableRoute(route: readonly string[]): boolean {
  return route.length > 0 && route.every((role) => OAR_ROLES.includes(role))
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
  const saved = getLastSavedChain()
  const shown = saved && isConfigurableRoute(route) ? saved : route

  if (!hasRole(ROLES.ADMIN) || !isConfigurableRoute(route)) return <>{children(shown)}</>
  if (editing) return <ApprovalChainEditor onClose={() => setEditing(false)} />
  return (
    <>
      {children(shown)}
      <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
        <PencilIcon /> Edit approvers
      </Button>
    </>
  )
}
