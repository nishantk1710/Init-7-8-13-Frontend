// The admin-configured OAR approval chain. Calls /api/v1/i7/approval-chain.
// The PUT is not retried (see apiFetch's callers for writes): saving twice is harmless, but a stale retry could
// overwrite a newer save.

import { apiFetch } from "@/lib/api/client"

export interface ApiApprovalChainConfig {
  /** Approver roles in approval order, first role first. */
  chain: string[]
  /** Roles the admin may add. */
  available_roles: string[]
  /** True when nothing has been saved yet and the built-in default applies. */
  is_default: boolean
}

export function fetchApprovalChain(): Promise<ApiApprovalChainConfig> {
  return apiFetch<ApiApprovalChainConfig>("/v1/i7/approval-chain")
}

/** The chain most recently saved in this browser session; the workflow cards show it without waiting for a reload. */
let lastSavedChain: string[] | null = null
export const getLastSavedChain = (): string[] | null => lastSavedChain

export async function saveApprovalChain(chain: string[]): Promise<ApiApprovalChainConfig> {
  const result = await apiFetch<ApiApprovalChainConfig>("/v1/i7/approval-chain", {
    method: "PUT",
    body: JSON.stringify({ chain }),
  })
  lastSavedChain = [...result.chain]
  return result
}
