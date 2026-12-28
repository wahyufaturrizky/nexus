// A tiny, framework-free event bus between the DOM UI and the WebGL scene.
// UI components write here; the scene reads it every frame inside useFrame,
// so interactions never trigger React re-renders of the canvas.

export type Mood = "idle" | "success" | "error";
export type SceneMode = "auth" | "app";

export const fx = {
  /** Short energy burst (button clicks, submits). Decays every frame. */
  pulse: 0,
  /** 0..1 eased towards focusTarget: a field is focused. */
  focus: 0,
  focusTarget: 0,
  /** Hyperspace boost on page transitions. Decays every frame. */
  warp: 0,
  mood: "idle" as Mood,
  moodUntil: 0,
  mode: "auth" as SceneMode,
  /** Pointer in normalised device coords (-1..1). */
  pointer: { x: 0, y: 0 },
  reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
};

export function pulse(amount = 0.6) {
  fx.pulse = Math.min(fx.pulse + amount, 1.6);
}

export function warp(amount = 1) {
  fx.warp = Math.max(fx.warp, amount);
}

let focusCount = 0;
export function setFocus(on: boolean) {
  focusCount = Math.max(0, focusCount + (on ? 1 : -1));
  fx.focusTarget = focusCount > 0 ? 1 : 0;
}

export function flash(mood: Exclude<Mood, "idle">, ms = 1400) {
  fx.mood = mood;
  fx.moodUntil = performance.now() + ms;
  pulse(mood === "error" ? 0.5 : 1);
}

export function setSceneMode(mode: SceneMode) {
  fx.mode = mode;
}

window.addEventListener(
  "pointermove",
  (e) => {
    fx.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    fx.pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
  },
  { passive: true },
);
