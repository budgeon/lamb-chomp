/** The dissolve from the splash to the first screen. */
export const FADE_MS = 200;
/** The splash leaves this long after `start`, even when the first screen never reports ready. */
export const SAFETY_MS = 3000;
/**
 * Frames between "ready" and `hide`. The field list's opening scroll and its pinned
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
}

const RELEASED = () => {};

/**
 * Hides the splash once per launch: when the first screen is laid out, no picture is
 * held, and both have stayed so for `SETTLE_FRAMES`; or after `SAFETY_MS`. Before
 * `start` and after `hide`, holding and reporting do nothing.
 */
export function createLaunch(): Launch {
  let started = false;
  // Set only while the splash is up.
  let splash: NativeSplash | null = null;
  let safety: ReturnType<typeof setTimeout> | undefined;
  let ready = false;
  let held = 0;
  let frame: number | null = null;

  const stopSettling = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  const hide = () => {
    const showing = splash;
    splash = null;
    clearTimeout(safety);
    stopSettling();
    showing?.hide();
  };
  const settle = (frames: number) => {
    frame = requestAnimationFrame(() => (frames > 1 ? settle(frames - 1) : hide()));
  };
  const check = () => {
    if (splash && ready && held === 0 && frame === null) settle(SETTLE_FRAMES);
  };

  return {
    start(native) {
      if (started) return;
      started = true;
      splash = native;
      safety = setTimeout(hide, SAFETY_MS);
      // If it fails, the splash leaves by itself, earlier than it should. The app still opens.
      native.preventAutoHideAsync().catch(() => {});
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
  };
}

/** The app's one launch. `index.ts` starts it (`start.ts`). */
export const launch = createLaunch();
