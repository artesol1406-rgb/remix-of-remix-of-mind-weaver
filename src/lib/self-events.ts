// Tiny event bus so the Reflect AI can control the InnerMind engine
// (main Beat: tempoMs, everyN, running) without lifting state between panels.
// Client-only. No-op during SSR.

export interface BeatControlPatch {
  tempoMs?: number;   // clamped inside InnerMindPanel
  everyN?: number;    // 3..12
  running?: boolean;
  nudge?: "contract" | "expand" | "pause" | "resume";
}

export const BEAT_CONTROL_EVENT = "self:beat-control";

export function dispatchBeatControl(patch: BeatControlPatch) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<BeatControlPatch>(BEAT_CONTROL_EVENT, { detail: patch }));
}

export function onBeatControl(handler: (patch: BeatControlPatch) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (e: Event) => {
    const ce = e as CustomEvent<BeatControlPatch>;
    if (ce.detail) handler(ce.detail);
  };
  window.addEventListener(BEAT_CONTROL_EVENT, listener);
  return () => window.removeEventListener(BEAT_CONTROL_EVENT, listener);
}
