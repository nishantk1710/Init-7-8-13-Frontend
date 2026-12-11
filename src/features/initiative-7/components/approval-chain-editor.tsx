"use client"

import { useEffect, useId, useState } from "react"
import { MinusIcon, PlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { fetchApprovalChain, saveApprovalChain, type ApprovalChainKind } from "@/features/initiative-7/services/approval-chain-api"
import { ApiError } from "@/lib/api/client"

/**
 * Inline editor for an approver chain (OAR conversions or stock items), shown inside the Action Center's "Approval workflow" card.
 * Remove (-) drops a role, Add Approver (+) appends one from the roles not already in the chain. Nothing changes
 * until Save; the backend refuses a save while OAR requests are mid-approval and its message is shown as it comes.
 */
export function ApprovalChainEditor({ kind, onClose }: { kind: ApprovalChainKind; onClose: () => void }) {
  const pickerId = useId()
  const [saved, setSaved] = useState<string[] | null>(null)
  const [chain, setChain] = useState<string[]>([])
  const [available, setAvailable] = useState<string[]>([])
  const [picked, setPicked] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchApprovalChain(kind)
      .then((config) => {
        if (cancelled) return
        setSaved(config.chain)
        setChain(config.chain)
        setAvailable(config.available_roles)
      })
      .catch(() => !cancelled && setError("The approval chain could not be loaded."))
    return () => {
      cancelled = true
    }
  }, [kind])

  const addable = available.filter((role) => !chain.includes(role))
  const dirty = saved !== null && (saved.length !== chain.length || saved.some((role, i) => role !== chain[i]))

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await saveApprovalChain(kind, chain)
      // Items already in approval were moved onto the new chain on the server, so reload to show where each one now
      // waits rather than draw the new chain over the old positions.
      window.location.reload()
    } catch (failure) {
      if (failure instanceof ApiError) setError(failure.detailText())
      else setError(failure instanceof Error ? failure.message : "The chain could not be saved.")
      setBusy(false)
    }
  }

  if (saved === null) {
    return <p className="text-[12px] text-muted-foreground">{error ?? "Loading approvers…"}</p>
  }

  return (
    <div className="flex flex-col gap-3">
      {chain.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">No approvers. Add at least one.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {chain.map((role, index) => (
            <li key={role} className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-foreground">
                <span className="mr-2 text-muted-foreground">{index + 1}</span>
                {role}
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive"
                aria-label={`Remove ${role}`}
                title={`Remove ${role}`}
                disabled={busy}
                onClick={() => setChain((current) => current.filter((r) => r !== role))}
              >
                <MinusIcon />
              </Button>
            </li>
          ))}
        </ol>
      )}

      {addable.length > 0 && (
        <div className="flex items-center gap-2">
          <label htmlFor={pickerId} className="sr-only">
            Role to add
          </label>
          <select
            id={pickerId}
            value={picked}
            onChange={(event) => setPicked(event.target.value)}
            disabled={busy}
            className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          >
            <option value="">Select a role…</option>
            {addable.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-success/40 bg-success/10 text-success hover:bg-success/20 hover:text-success"
            disabled={busy || !picked}
            onClick={() => {
              setChain((current) => [...current, picked])
              setPicked("")
            }}
          >
            <PlusIcon /> Add Approver
          </Button>
        </div>
      )}

      {error && <p className="text-[12px] text-destructive">{error}</p>}

      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={busy || !dirty || chain.length === 0} onClick={save}>
          {busy ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
