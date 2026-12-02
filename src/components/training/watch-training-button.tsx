"use client"

import { PlayCircle } from "lucide-react"

import { useTrainingPlayer } from "@/components/training/training-player"
import { buttonVariants } from "@/components/ui/button"
import type { TrainingModule } from "@/lib/api/training"
import { cn } from "@/lib/utils"

/** "Walkthrough" on a home module card: opens the module's walkthrough video in the shared player, large. */
export function WatchTrainingButton({
  initiative,
  title,
  className,
}: {
  initiative: TrainingModule
  title: string
  className?: string
}) {
  const { open } = useTrainingPlayer()
  return (
    <button
      type="button"
      onClick={() => open(initiative, title)}
      className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 w-full gap-2 text-[15px]", className)}
    >
      <PlayCircle />
      Walkthrough
    </button>
  )
}
