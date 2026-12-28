/**
 * Turns planned sounds into sources on an audio context's clock, all at once, so no timer
 * is involved after that. The context, the decoded files and the clock are passed in, so no
 * React, Expo or audio library here. Plan only while the context runs: `device.ts` sees to it.
 *
 * - A batch moves earlier by the output latency, or by what fits before its first sound.
 *   It moves as one, so the gaps never change.
 * - So a sound may have started here while the player, which goes by when it is heard,
 *   still sees it waiting. Asked for again, it is left as it is and never sounds twice.
 * - Every time on the audio clock is in seconds; everything else is in ms.
 */
import { GAP_MS, LATE_MS } from '../play/haptics';
import { SOUND_FILES } from '../play/sound';
import type { SoundFile, SoundKind } from '../play/sound';
import type { Cue } from './player';

/** A stopped sound goes down to nothing in this many ms. */
export const FADE_MS = 30;
/** A sound this close to its start is not dropped: the stop could land just after it began, and click. */
const TOO_CLOSE_MS = 12;
/** Room kept between now and a batch moved earlier, so that it is still ahead. */
const LEAD_MS = 8;
/** The source ends this long after its fade. */
const TAIL_MS = 5;

const BITES = SOUND_FILES.filter((file) => file.startsWith('bite'));

/** The calls used of `react-native-audio-api`. `B` is a decoded file. */
export interface VoiceContext<B> {
  readonly currentTime: number;
  readonly outputLatency: number;
  readonly destination: object;
  createGain(): VoiceGain;
  createBufferSource(): VoiceSource<B>;
}
export interface VoiceGain {
  readonly gain: {
    setValueAtTime(value: number, at: number): unknown;
    linearRampToValueAtTime(value: number, at: number): unknown;
  };
  connect(to: object): unknown;
  disconnect(): void;
}
export interface VoiceSource<B> {
  buffer: B | null;
  onended: ((event: never) => void) | null | undefined;
  connect(to: object): unknown;
  start(when: number): void;
  stop(when: number): void;
}

export interface Voices {
  /** Skips what is more than `lateMs` late. */
  play(cues: readonly Cue[], lateMs?: number): void;
  drop(): void;
  dropBites(): void;
  silence(): void;
  cut(): void;
  /** Everything off at once, without a fade. For an engine that stops: nothing may sound when it starts again. */
  halt(): void;
}

interface Part<B> {
  cue: Cue;
  file: SoundFile;
  /** On the audio clock. */
  when: number;
  source: VoiceSource<B>;
  /** Dropped before it started, or finished. */
  over: boolean;
}

/** The bites of one batch, or one other sound, with a volume of their own. */
interface Group<B> {
  kind: SoundKind;
  volume: VoiceGain;
  parts: Part<B>[];
  fading: boolean;
}

export function createVoices<B>(
  ctx: VoiceContext<B>,
  /** Without a file that did not decode: its sound is skipped. */
  buffers: Readonly<Partial<Record<SoundFile, B>>>,
  now: () => number,
): Voices {
  const groups = new Set<Group<B>>();
  /** The bites of the last batch, less what was dropped, after the last bite before them. In time order. */
  let bites: Part<B>[] = [];

  /** Read for each batch: it changes with headphones. */
  function latencyMs() {
    const s = ctx.outputLatency;
    return s >= 0 && s <= 1 ? s * 1000 : 0;
  }

  /** Whether this sound has started, or is about to, though the player still sees it waiting. */
  function underWay(kind: SoundKind, time: number) {
    return [...groups].some((g) => g.kind === kind && !g.fading && g.parts.some((p) => !p.over && p.cue.due > time));
  }

  /** How much earlier a batch is asked for than it is due. Negative: later. */
  function shiftMs(batch: readonly Cue[], time: number, clock: number) {
    const room = batch[0].due - time;
    const shift = room >= LEAD_MS ? Math.min(latencyMs(), room - LEAD_MS) : Math.min(0, room);
    const lastBite = bites.at(-1);
    if (!lastBite || batch.some((cue) => cue.bite)) return shift;
    // It may have had less room to move than this batch has.
    return Math.min(shift, room - GAP_MS - (lastBite.when - clock) * 1000);
  }

  function fileFor(kind: SoundKind): SoundFile {
    if (kind !== 'bite') return kind;
    const whole = BITES.filter((file) => buffers[file] !== undefined);
    const last = bites.at(-1);
    return whole[(last ? whole.indexOf(last.file) + 1 : 0) % whole.length] ?? BITES[0];
  }

  function newGroup(kind: SoundKind): Group<B> {
    const volume = ctx.createGain();
    volume.connect(ctx.destination);
    return { kind, volume, parts: [], fading: false };
  }

  function start(cue: Cue, when: number, group: Group<B>) {
    const file = fileFor(cue.kind);
    const buffer = buffers[file];
    if (buffer === undefined) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(group.volume);
    const part: Part<B> = { cue, file, when, source, over: false };
    source.onended = () => {
      // A handler keeps its source alive in native code.
      source.onended = null;
      part.over = true;
      if (group.parts.every((p) => p.over)) forget(group);
    };
    source.start(when);
    group.parts.push(part);
    groups.add(group);
    if (cue.bite) bites.push(part);
  }

  function forget(group: Group<B>) {
    groups.delete(group);
    group.volume.disconnect();
  }

  function drop(which: (cue: Cue) => boolean = () => true) {
    const soon = ctx.currentTime + TOO_CLOSE_MS / 1000;
    const dropped = new Set<Part<B>>();
    for (const group of groups) {
      for (const part of group.parts) {
        if (group.fading || part.over || part.when <= soon || !which(part.cue)) continue;
        part.source.stop(0);
        part.over = true;
        dropped.add(part);
      }
    }
    // The next bite follows the last one heard.
    bites = bites.filter((part) => !dropped.has(part));
  }

  function fade(group: Group<B>) {
    const sounding = group.parts.filter((part) => !part.over);
    if (group.fading || sounding.length === 0) return;
    group.fading = true;
    const clock = ctx.currentTime;
    group.volume.gain.setValueAtTime(1, clock);
    group.volume.gain.linearRampToValueAtTime(0, clock + FADE_MS / 1000);
    for (const { source } of sounding) source.stop(clock + (FADE_MS + TAIL_MS) / 1000);
  }

  return {
    play(cues, lateMs = LATE_MS) {
      const time = now();
      const clock = ctx.currentTime;
      const batch = cues.filter(({ due, bite, kind }) => time - due <= lateMs && (bite || !underWay(kind, time)));
      if (batch.length === 0) return;
      const shift = shiftMs(batch, time, clock);
      bites = bites.slice(-1);
      let biteGroup: Group<B> | null = null;
      for (const cue of batch) {
        // A blocked swipe again: its sound starts again.
        if (cue.kind === 'blocked') groups.forEach((g) => void (g.kind === 'blocked' && fade(g)));
        const group: Group<B> = cue.bite ? (biteGroup ??= newGroup(cue.kind)) : newGroup(cue.kind);
        start(cue, clock + (cue.due - time - shift) / 1000, group);
      }
    },
    drop: () => drop(),
    dropBites: () => drop((cue) => cue.bite),
    silence() {
      drop();
      groups.forEach((group) => void (group.kind !== 'bite' && fade(group)));
    },
    cut() {
      drop();
      groups.forEach(fade);
    },
    halt() {
      drop();
      for (const group of groups) {
        for (const { source } of group.parts) {
          source.onended = null;
          source.stop(0);
        }
        forget(group);
      }
    },
  };
}
