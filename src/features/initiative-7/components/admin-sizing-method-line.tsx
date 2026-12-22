"use client"

import { useSizingMethod } from "@/features/initiative-7/hooks/use-sizing-method"
import { sizingMethodAdminLine } from "@/features/initiative-7/utils/sizing-info"
import { useRoles } from "@/hooks/use-roles"
import { ROLES } from "@/lib/auth/roles"

/**
 * The sizing method in force, as one read-only line, for an Admin only. Anyone else sees nothing and the request is never
 * made for them (the backend answers 403 to a non-admin).
 */
export function AdminSizingMethodLine() {
  const { hasRole } = useRoles()
  const isAdmin = hasRole(ROLES.ADMIN)
  const info = useSizingMethod(isAdmin)
  if (!isAdmin || !info) return null
  return (
    <p className="text-xs text-muted-foreground" data-testid="admin-sizing-method">
      {sizingMethodAdminLine(info)}
    </p>
  )
}
