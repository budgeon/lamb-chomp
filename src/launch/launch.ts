/** The dissolve from the splash to the first screen. */
export const FADE_MS = 200;
/** The splash stays at least this long after `start` (owner, 23 Dec 2026). */
export const MIN_MS = 1500;
/** The splash leaves this long after `start`, even when the first screen never reports ready. */
export const SAFETY_MS = 3000;
/**
 * Frames between all being ready and `hide`. The field list's opening scroll and its pinned
 * header reach the screen on different native queues, a frame or so after JS is done.
 */
const SETTLE_FRAMES = 2;

/** The part of `expo-splash-screen` this needs. */
export interface NativeSplash {
  preventAutoHideAsync(): Promise<unknown>;
  setOptions(options: { fade: boolean; duration: number }): void;
  hide(): void;
}

export interface Launch {
  /** Keeps the splash up. Call it once, before App loads; later calls do nothing. */
  start(splash: NativeSplash): void;
  /** A picture that is not showing yet. Returns its release; a second release does nothing. */
  hold(): () => void;
  /** The first screen is laid out in its final place. Its pictures may still be loading. */
  screenReady(): void;
  /** True from `start` until `hide`: the app is under the splash and must take no input. */
  covering(): boolean;
  /** Calls `listener` when `covering` ends. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

const RELEASED = () => {};

/**
 * Hides the splash once per launch: when `MIN_MS` have passed, the first screen is laid
 * out and no picture is held, all for `SETTLE_FRAMES`; or after `SAFETY_MS`. Before
 * `start` and after `hide`, holding and reporting do nothing.
 */
export function createLaunch(): Launch {
  let started = false;
  // Set only while the splash is up.
  let splash: NativeSplash | null = null;
  let safety: ReturnType<typeof setTimeout> | undefined;
  // Set until `MIN_MS` have passed.
  let minimum: ReturnType<typeof setTimeout> | undefined;
  let covering = false;
  const listeners = new Set<() => void>();
  let ready = false;
  let held = 0;
  let frame: number | null = null;

  const stopSettling = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  const uncover = () => {
    if (!covering) return;
    covering = false;
    listeners.forEach((listener) => listener());
  };
  const hide = () => {
    const showing = splash;
    splash = null;
    clearTimeout(safety);
    clearTimeout(minimum);
    stopSettling();
    uncover();
    showing?.hide();
  };
  const settle = (frames: number) => {
    frame = requestAnimationFrame(() => (frames > 1 ? settle(frames - 1) : hide()));
  };
  const check = () => {
    if (splash && ready && held === 0 && minimum === undefined && frame === null) settle(SETTLE_FRAMES);
  };

  return {
    start(native) {
      if (started) return;
      started = true;
      splash = native;
      safety = setTimeout(hide, SAFETY_MS);
      minimum = setTimeout(() => {
        minimum = undefined;
        check();
      }, MIN_MS);
      covering = true;
      // `true` when the splash is held. Without the native module, or on an error, there is
      // none or it leaves by itself, so it covers nothing. The app still opens.
      native.preventAutoHideAsync().then((kept) => {
        if (kept !== true) uncover();
      }, uncover);
      native.setOptions({ fade: true, duration: FADE_MS });
    },
    hold() {
      if (!splash) return RELEASED;
      let holding = true;
      held += 1;
      stopSettling();
      return () => {
        if (!holding) return;
        holding = false;
        held -= 1;
        check();
      };
    },
    screenReady() {
      ready = true;
      check();
    },
    covering: () => covering,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** The app's one launch. `index.ts` starts it (`start.ts`). */
export const launch = createLaunch();
