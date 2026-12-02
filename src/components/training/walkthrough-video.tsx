"use client"

import { useEffect, useLayoutEffect, useRef } from "react"
import { Maximize2, Minimize2, PictureInPicture2, RotateCcw, Undo2, Volume2, VolumeX } from "lucide-react"

import { IDLE_MEDIA, VideoButton, useTrainingPlayer } from "@/components/training/training-player"
import { Button } from "@/components/ui/button"
import { formatDuration, type TrainingModule } from "@/lib/api/training"
import { cn } from "@/lib/utils"

/**
 * A module's walkthrough, playing in its home card. The video itself belongs to the shared
 * player (training-player.tsx): this box is only where it sits while it is in the card. Over
 * it, top right: mute, picture-in-picture, minimise (to the mini player, which keeps playing
 * across pages) and maximise (the large view). The browser's own controls do the rest: play,
 * seek, volume, speed, full screen.
 */
export function WalkthroughVideo({ initiative, title }: { initiative: TrainingModule; title: string }) {
  const player = useTrainingPlayer()
  const { ensureVideos, attachSlot, detachSlot } = player
  const slot = useRef<HTMLDivElement>(null)

  useEffect(() => {
    ensureVideos()
  }, [ensureVideos])

  // Before paint, so the video is in place on the first frame, and taken out (or moved to
  // the mini player) before the card leaves the page.
  useLayoutEffect(() => {
    const box = slot.current
    if (!box) return
    attachSlot(initiative, box)
    return () => detachSlot(initiative, box)
  }, [initiative, attachSlot, detachSlot])

  const video = player.list.videos.find((v) => v.initiative === initiative)
  const state = player.media[initiative] ?? IDLE_MEDIA
  const away = player.out?.initiative === initiative ? player.out.mode : null
  const loading = player.list.status === "idle" || player.list.status === "loading"
  const unavailable =
    !loading && (player.list.status === "error" || !video?.url || state.broken)

  return (
    <div>
      <div
        className="group/walk relative aspect-video overflow-hidden rounded-xl bg-black ring-1 ring-foreground/10"
        data-walkthrough={initiative}
        role="group"
        aria-label={`Walkthrough: ${title}`}
      >
        <div ref={slot} className="absolute inset-0" />

        {loading && <div className="absolute inset-0 animate-pulse bg-muted" aria-label="Loading walkthrough" />}

        {unavailable && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black p-4 text-center text-sm text-white/85">
            <p>This walkthrough cannot be played right now.</p>
            <Button variant="secondary" size="sm" onClick={() => player.retry(initiative)}>
              <RotateCcw />
              Try again
            </Button>
          </div>
        )}

        {away && !unavailable && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black p-4 text-center text-sm text-white/85">
            <p>{away === "mini" ? "Playing in the mini player" : "Open in the large view"}</p>
            <Button variant="secondary" size="sm" onClick={player.backToCard}>
              <Undo2 />
              Bring it back here
            </Button>
          </div>
        )}

        {!away && !unavailable && !loading && (
          <div
            className={cn(
              "absolute top-2 right-2 flex gap-1.5 transition-opacity",
              state.playing
                ? "opacity-0 group-hover/walk:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100"
                : "opacity-100"
            )}
          >
            <VideoButton
              label={state.muted ? "Unmute" : "Mute"}
              pressed={state.muted}
              onClick={() => player.toggleMute(initiative)}
            >
              {state.muted ? <VolumeX /> : <Volume2 />}
            </VideoButton>
            {player.pipSupported && (
              <VideoButton
                label={state.pip ? "Exit picture-in-picture" : "Picture-in-picture"}
                pressed={state.pip}
                onClick={() => player.togglePip(initiative)}
              >
                <PictureInPicture2 />
              </VideoButton>
            )}
            <VideoButton label="Minimise" onClick={() => player.moveOut(initiative, "mini")}>
              <Minimize2 />
            </VideoButton>
            <VideoButton label="Maximise" onClick={() => player.moveOut(initiative, "large")}>
              <Maximize2 />
            </VideoButton>
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Walkthrough{video ? ` · ${formatDuration(video.duration_seconds)}` : ""}
      </p>
    </div>
  )
}
