// The admin-configured approval chains. Calls /api/v1/i7/approval-chain/{kind}.
// "oar" is the Convert to OAR chain; "stock" is the chain stock items (ROP/Max) follow.

import { apiFetch } from "@/lib/api/client"

export type ApprovalChainKind = "oar" | "stock"

export interface ApiApprovalChainConfig {
  /** Approver roles in approval order, first role first. */
  chain: string[]
  /** Roles the admin may add. */
  available_roles: string[]
  /** True when nothing has been saved yet and the built-in default applies. */
  is_default: boolean
}

export function fetchApprovalChain(kind: ApprovalChainKind): Promise<ApiApprovalChainConfig> {
  return apiFetch<ApiApprovalChainConfig>(`/v1/i7/approval-chain/${kind}`)
}

/** Save a new version of the chain. It applies at once, including to items already in approval. */
export function saveApprovalChain(kind: ApprovalChainKind, chain: string[]): Promise<ApiApprovalChainConfig> {
  return apiFetch<ApiApprovalChainConfig>(`/v1/i7/approval-chain/${kind}`, {
    method: "POST",
    body: JSON.stringify({ chain }),
  })
}
