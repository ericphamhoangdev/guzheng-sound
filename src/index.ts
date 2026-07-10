// SPDX-License-Identifier: MIT
// Copyright (c) 2026 ericphamhoangdev

/**
 * guzheng-sound — a tiny, dependency-free Web Audio engine that makes a
 * browser sound like a guzheng (古筝). Karplus–Strong plucked-string synthesis
 * with support for note plucking, press-bends, tremolo (摇指), vibrato and
 * glissando.
 *
 * @packageDocumentation
 */

/** Minimal shape of the browser's (possibly prefixed) AudioContext constructor. */
type AudioContextCtor = typeof AudioContext;

interface AudioContextHost {
  AudioContext?: AudioContextCtor;
  webkitAudioContext?: AudioContextCtor;
}

/** Options for {@link Guzheng}. */
export interface GuzhengOptions {
  /**
   * Bring your own `AudioContext`. If omitted, one is created lazily on the
   * first sound (which also satisfies browser autoplay policies when the first
   * pluck happens inside a user gesture).
   */
  audioContext?: AudioContext;
  /**
   * MIDI note number for each physical string, low to high. Defaults to the
   * standard 21-string D-major-pentatonic tuning (D2…D6). Pass your own array
   * to model a differently tuned or sized instrument.
   */
  tuning?: number[];
  /** Add a subtle convolution reverb. Default `true`. */
  reverb?: boolean;
  /** Reverb wet amount, 0–1. Default `0.25`. */
  reverbMix?: number;
  /** Master output volume, 0–1. Default `0.9`. */
  masterVolume?: number;
  /**
   * How many seconds of string decay to render into each buffer. Longer =
   * more natural tail but more memory. Default `8`.
   */
  sustainSeconds?: number;
}

/** Vibrato (pitch wobble) settings. */
export interface VibratoOptions {
  /** LFO rate in Hz. Default `5.5`. */
  rateHz?: number;
  /** Pitch depth in cents. Default `9`. */
  depthCents?: number;
}

/** Options for a single {@link Guzheng.pluck}. */
export interface PluckOptions {
  /** Loudness, 0–1. Default `0.9`. */
  velocity?: number;
  /**
   * Press-bend the note up by this many semitones during the attack — the
   * guzheng left-hand technique that turns string 3 (mi) into 4, or 6 (la)
   * into 7. Use `1` for a semitone, `2` for a whole tone. Default `0`.
   */
  bend?: number;
  /** Same as {@link PluckOptions.bend} but expressed in cents. Overrides `bend`. */
  bendCents?: number;
  /** Add vibrato. `true` uses the defaults; pass an object to tune it. */
  vibrato?: boolean | VibratoOptions;
  /** Per-note capo, in semitones, added on top of the instrument transpose. */
  transpose?: number;
  /** `AudioContext` time to start at. Default: now. */
  when?: number;
}

/** Options for {@link Guzheng.tremolo}. */
export interface TremoloOptions extends PluckOptions {
  /** Milliseconds between re-plucks. Default `62`. */
  intervalMs?: number;
  /** Total duration in ms. Omit to roll until you call `.stop()`. */
  durationMs?: number;
}

/** Options for {@link Guzheng.glissando}. */
export interface GlissandoOptions extends PluckOptions {
  /** Milliseconds between adjacent strings. Default `36`. */
  stepMs?: number;
}

/** A handle for a rolling tremolo. Call {@link TremoloHandle.stop} to end it. */
export interface TremoloHandle {
  /** Stop the roll. */
  stop(): void;
  /** `true` until stopped. */
  readonly active: boolean;
}

const PENTATONIC_OFFSETS = [0, 2, 4, 7, 9]; // D E F# A B relative to the root
const DEFAULT_ROOT_MIDI = 38; // D2

/**
 * Upper bound on the number of strings we will model. A guzheng has 21–26
 * strings; this generous cap only exists to keep buffer allocation bounded and
 * to turn a hostile `standardTuning(Infinity)` into a clear error instead of a
 * hang or out-of-memory crash.
 */
const MAX_STRINGS = 256;

/**
 * Bounds on `sustainSeconds`. The lower bound keeps buffers non-empty; the upper
 * bound caps per-string memory (`sampleRate * sustainSeconds` samples each).
 */
const MIN_SUSTAIN_SECONDS = 0.05;
const MAX_SUSTAIN_SECONDS = 30;

/**
 * Build the standard guzheng tuning: a D-major pentatonic ladder.
 *
 * @param stringCount - number of strings, an integer in `[0, 256]` (default 21)
 * @param rootMidi - MIDI note of the lowest string (default 38 = D2)
 * @throws RangeError if `stringCount` is not an integer in `[0, 256]`, or if
 *   `rootMidi` is not finite. This is deliberate: `standardTuning(Infinity)`
 *   would otherwise loop forever.
 */
export function standardTuning(stringCount = 21, rootMidi = DEFAULT_ROOT_MIDI): number[] {
  if (!Number.isInteger(stringCount) || stringCount < 0 || stringCount > MAX_STRINGS) {
    throw new RangeError(
      `guzheng-sound: stringCount must be an integer in [0, ${MAX_STRINGS}], received ${stringCount}.`
    );
  }
  if (!Number.isFinite(rootMidi)) {
    throw new RangeError(`guzheng-sound: rootMidi must be a finite number, received ${rootMidi}.`);
  }
  const tuning: number[] = [];
  for (let i = 0; i < stringCount; i += 1) {
    const group = Math.floor(i / PENTATONIC_OFFSETS.length);
    const pos = i % PENTATONIC_OFFSETS.length;
    tuning.push(rootMidi + 12 * group + PENTATONIC_OFFSETS[pos]);
  }
  return tuning;
}

/** Convert a MIDI note number to its frequency in Hz (A4 = 69 = 440 Hz). */
export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11
};

/**
 * Parse a scientific-pitch note name (e.g. `"D4"`, `"F#3"`, `"Bb2"`) into a
 * MIDI note number. Returns `null` if it can't be parsed.
 */
export function noteToMidi(name: string): number | null {
  const match = /^([A-Ga-g])([#♯b♭]?)(-?\d+)$/.exec(name.trim());
  if (!match) return null;
  const base = NOTE_TO_SEMITONE[match[1].toUpperCase()];
  if (base === undefined) return null;
  const accidental = match[2] === "#" || match[2] === "♯" ? 1 : match[2] === "b" || match[2] === "♭" ? -1 : 0;
  const octave = Number.parseInt(match[3], 10);
  return base + accidental + 12 * (octave + 1);
}

/**
 * A single ringing string. Returned by {@link Guzheng.pluck} so you can bend or
 * release it while it sounds.
 */
export class Voice {
  /** The underlying buffer source. */
  readonly source: AudioBufferSourceNode;
  private readonly ctx: AudioContext;
  private readonly gainNode: GainNode;
  private readonly baseDetune: number;
  private stopped = false;

  /** @internal */
  constructor(ctx: AudioContext, source: AudioBufferSourceNode, gainNode: GainNode, baseDetune: number) {
    this.ctx = ctx;
    this.source = source;
    this.gainNode = gainNode;
    this.baseDetune = baseDetune;
  }

  /**
   * Glide the pitch to `semitones` above the note's base pitch (0 returns it to
   * the un-bent pitch). Great for the left-hand press-and-release wobble.
   *
   * @param semitones - target offset from the base pitch
   * @param glideSeconds - ramp time (default `0.1`)
   */
  bend(semitones: number, glideSeconds = 0.1): void {
    if (this.stopped) return;
    const now = this.ctx.currentTime;
    const target = this.baseDetune + semitones * 100;
    this.source.detune.cancelScheduledValues(now);
    this.source.detune.setValueAtTime(this.source.detune.value, now);
    this.source.detune.linearRampToValueAtTime(target, now + Math.max(0.001, glideSeconds));
  }

  /** Fade the string out over `fadeSeconds` (default `0.4`), then stop it. */
  release(fadeSeconds = 0.4): void {
    if (this.stopped) return;
    this.stopped = true;
    const now = this.ctx.currentTime;
    const g = this.gainNode.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(g.value, 0.0001), now);
    g.exponentialRampToValueAtTime(0.0001, now + Math.max(0.01, fadeSeconds));
    try {
      this.source.stop(now + Math.max(0.01, fadeSeconds) + 0.02);
    } catch {
      /* already stopped */
    }
  }

  /** Stop the string immediately. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    try {
      this.source.stop();
    } catch {
      /* already stopped */
    }
  }
}

/**
 * A playable guzheng. Create one, then {@link Guzheng.pluck} strings.
 *
 * ```ts
 * const gz = new Guzheng();
 * document.addEventListener("pointerdown", () => gz.pluck(10)); // middle D
 * ```
 */
export class Guzheng {
  /** The default 21-string D-pentatonic tuning (MIDI numbers). */
  static readonly DEFAULT_TUNING = standardTuning();

  /** Whether the current environment supports the Web Audio API. */
  static isSupported(): boolean {
    if (typeof globalThis === "undefined") return false;
    const host = globalThis as AudioContextHost;
    return Boolean(host.AudioContext || host.webkitAudioContext);
  }

  /** MIDI note of each string, low → high. */
  readonly tuning: number[];

  private readonly options: Required<Omit<GuzhengOptions, "audioContext" | "tuning">>;
  private ctx: AudioContext | null;
  private readonly ownsContext: boolean;
  private master: GainNode | null = null;
  private reverbSend: ConvolverNode | null = null;
  private readonly buffers: Array<AudioBuffer | null>;
  private readonly voices = new Set<Voice>();
  private readonly tremolos = new Set<TremoloHandle>();
  private transposeSemitones = 0;
  private disposed = false;

  constructor(options: GuzhengOptions = {}) {
    this.tuning = normalizeTuning(options.tuning);
    this.buffers = this.tuning.map(() => null);
    this.ctx = options.audioContext ?? null;
    this.ownsContext = !options.audioContext;
    this.options = {
      reverb: options.reverb ?? true,
      reverbMix: clampNumber(options.reverbMix, 0.25, 0, 1),
      masterVolume: clampNumber(options.masterVolume, 0.9, 0, 1),
      sustainSeconds: clampNumber(options.sustainSeconds, 8, MIN_SUSTAIN_SECONDS, MAX_SUSTAIN_SECONDS)
    };
    if (this.ctx) this.buildGraph(this.ctx);
  }

  /** The number of strings. */
  get stringCount(): number {
    return this.tuning.length;
  }

  /**
   * The live `AudioContext`, creating it if necessary. Call this (or any sound
   * method) from a user gesture so the browser allows audio.
   */
  get context(): AudioContext {
    if (this.disposed) {
      throw new Error("guzheng-sound: this Guzheng has been disposed and can no longer be used.");
    }
    if (this.ctx) return this.ctx;
    const host = globalThis as AudioContextHost;
    const Ctor = host.AudioContext ?? host.webkitAudioContext;
    if (!Ctor) throw new Error("guzheng-sound: the Web Audio API is not available in this environment.");
    this.ctx = new Ctor();
    this.buildGraph(this.ctx);
    return this.ctx;
  }

  /** Whether {@link Guzheng.dispose} has been called on this instance. */
  get isDisposed(): boolean {
    return this.disposed;
  }

  /** Resume a suspended `AudioContext` (returns a promise you can ignore). */
  resume(): Promise<void> {
    const ctx = this.context;
    if (isOfflineContext(ctx) || ctx.state !== "suspended") return Promise.resolve();
    return ctx.resume().catch(() => undefined);
  }

  /**
   * Set a global capo, in semitones. Affects notes plucked afterwards.
   * Non-finite values are ignored; the value is clamped to ±120 semitones.
   */
  setTranspose(semitones: number): void {
    this.transposeSemitones = clampNumber(semitones, this.transposeSemitones, -120, 120);
  }

  /** The current global transpose, in semitones. */
  getTranspose(): number {
    return this.transposeSemitones;
  }

  /**
   * Find the string whose pitch is closest to a MIDI note — handy for mapping
   * arbitrary melodies onto the physical strings.
   */
  nearestString(midi: number): number {
    let best = 0;
    let bestDelta = Infinity;
    for (let i = 0; i < this.tuning.length; i += 1) {
      const delta = Math.abs(this.tuning[i] - midi);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = i;
      }
    }
    return best;
  }

  /**
   * Pluck a string by index (0 = lowest). Returns a {@link Voice} you can bend
   * or release. Out-of-range indices are ignored and return `null`.
   */
  pluck(stringIndex: number, options: PluckOptions = {}): Voice | null {
    if (stringIndex < 0 || stringIndex >= this.tuning.length || !Number.isInteger(stringIndex)) return null;

    const ctx = this.context;
    if (!isOfflineContext(ctx) && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    if (!this.master) this.buildGraph(ctx);

    const buffer = this.getBuffer(stringIndex);
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const now = ctx.currentTime;
    const requestedWhen = options.when;
    const when = Number.isFinite(requestedWhen) ? Math.max(0, requestedWhen as number) : now;
    const transpose =
      clampNumber(this.transposeSemitones, 0, -120, 120) + clampNumber(options.transpose, 0, -120, 120);
    const baseDetune = transpose * 100 + (Math.random() * 2 - 1) * 4;
    const rawBendCents = options.bendCents ?? (options.bend ? options.bend * 100 : 0);
    const bendCents = Number.isFinite(rawBendCents) ? rawBendCents : 0;

    source.detune.setValueAtTime(baseDetune, when);
    if (bendCents) source.detune.linearRampToValueAtTime(baseDetune + bendCents, when + 0.06);

    if (options.vibrato) {
      const cfg = options.vibrato === true ? {} : options.vibrato;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = clampNumber(cfg.rateHz, 5.5, 0.01, 100);
      lfoGain.gain.value = clampNumber(cfg.depthCents, 9, 0, 1200);
      lfo.connect(lfoGain).connect(source.detune);
      lfo.start(when);
      lfo.stop(when + this.options.sustainSeconds);
    }

    const velocity = clampNumber(options.velocity, 0.9, 0, 1);
    const gainNode = ctx.createGain();
    gainNode.gain.value = velocity * 0.85;
    source.connect(gainNode);
    gainNode.connect(this.master as GainNode);
    if (this.reverbSend) gainNode.connect(this.reverbSend);

    const voice = new Voice(ctx, source, gainNode, baseDetune);
    this.voices.add(voice);
    source.onended = () => this.voices.delete(voice);
    source.start(when);
    return voice;
  }

  /**
   * Pluck the string closest to a MIDI note. Convenience over
   * {@link Guzheng.nearestString} + {@link Guzheng.pluck}.
   */
  pluckMidi(midi: number, options: PluckOptions = {}): Voice | null {
    return this.pluck(this.nearestString(midi), options);
  }

  /**
   * Pluck the string closest to a note name like `"D4"`. Returns `null` if the
   * name can't be parsed.
   */
  pluckNote(name: string, options: PluckOptions = {}): Voice | null {
    const midi = noteToMidi(name);
    return midi === null ? null : this.pluckMidi(midi, options);
  }

  /**
   * Roll a string as a tremolo (摇指) — rapid repeated plucks. Returns a handle;
   * call `.stop()` to end it (or pass `durationMs`).
   */
  tremolo(stringIndex: number, options: TremoloOptions = {}): TremoloHandle {
    // Touch the context up front so a disposed instance throws before any timer
    // is scheduled, rather than ticking uselessly in the background.
    void this.context;

    const interval = clampNumber(options.intervalMs, 62, 20, 60_000);
    const baseVelocity = clampNumber(options.velocity, 0.55, 0, 1);
    let stopped = false;
    let id: ReturnType<typeof setInterval> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = () => {
      if (stopped) return;
      this.pluck(stringIndex, { ...options, velocity: clamp(baseVelocity + Math.random() * 0.12, 0, 1) });
    };

    const handle: TremoloHandle = {
      stop: () => {
        if (stopped) return;
        stopped = true;
        if (id !== undefined) clearInterval(id);
        if (timer !== undefined) clearTimeout(timer);
        this.tremolos.delete(handle);
      },
      get active() {
        return !stopped;
      }
    };

    this.tremolos.add(handle);
    tick();
    id = setInterval(tick, interval);

    if (options.durationMs !== undefined && Number.isFinite(options.durationMs)) {
      timer = setTimeout(() => handle.stop(), Math.max(0, options.durationMs));
    }
    return handle;
  }

  /**
   * Sweep across a range of strings — the signature guzheng glissando/花指.
   * Plays from `fromString` to `toString` inclusive, one string per `stepMs`.
   * Returns the scheduled {@link Voice}s.
   */
  glissando(fromString: number, toString: number, options: GlissandoOptions = {}): Voice[] {
    if (!Number.isFinite(fromString) || !Number.isFinite(toString)) {
      throw new RangeError("guzheng-sound: glissando bounds must be finite numbers.");
    }
    const ctx = this.context;
    const last = this.tuning.length - 1;
    if (last < 0) return [];
    // Clamp both endpoints into the valid string range so the loop is always
    // bounded, even if the caller passes wildly out-of-range indices.
    const from = clampNumber(Math.round(fromString), 0, 0, last);
    const to = clampNumber(Math.round(toString), 0, 0, last);
    const step = from <= to ? 1 : -1;
    const stepMs = clampNumber(options.stepMs, 36, 0, 60_000);
    const voices: Voice[] = [];
    let n = 0;
    for (let i = from; step > 0 ? i <= to : i >= to; i += step) {
      const when = ctx.currentTime + (n * stepMs) / 1000;
      const voice = this.pluck(i, { ...options, when });
      if (voice) voices.push(voice);
      n += 1;
    }
    return voices;
  }

  /** Stop every ringing string immediately. */
  stopAll(): void {
    for (const voice of Array.from(this.voices)) voice.stop();
    this.voices.clear();
  }

  /**
   * Release all resources. Stops every voice and every rolling tremolo, and, if
   * this instance created its own `AudioContext`, closes it. Disposal is
   * permanent: any later sound call throws. Calling `dispose()` twice is a
   * no-op.
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const handle of Array.from(this.tremolos)) handle.stop();
    this.tremolos.clear();
    this.stopAll();

    for (const node of [this.master, this.reverbSend]) {
      try {
        node?.disconnect();
      } catch {
        /* already disconnected */
      }
    }

    if (this.ownsContext && this.ctx) {
      void this.ctx.close();
    }
    this.ctx = null;
    this.master = null;
    this.reverbSend = null;
    for (let i = 0; i < this.buffers.length; i += 1) this.buffers[i] = null;
  }

  // --- internals -----------------------------------------------------------

  private buildGraph(ctx: AudioContext): void {
    if (this.master) return;

    const master = ctx.createGain();
    master.gain.value = this.options.masterVolume;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 24;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    master.connect(comp).connect(ctx.destination);

    if (this.options.reverb) {
      const convolver = ctx.createConvolver();
      convolver.buffer = makeImpulse(ctx, 2.0, 2.4);
      const wet = ctx.createGain();
      wet.gain.value = this.options.reverbMix;
      convolver.connect(wet).connect(master);
      this.reverbSend = convolver;
    }

    this.master = master;
  }

  private getBuffer(stringIndex: number): AudioBuffer {
    const cached = this.buffers[stringIndex];
    if (cached) return cached;
    const buffer = makeKarplus(
      this.context,
      midiToFrequency(this.tuning[stringIndex]),
      this.options.sustainSeconds
    );
    this.buffers[stringIndex] = buffer;
    return buffer;
  }
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Normalize an optional numeric input: fall back to `fallback` when the value is
 * `undefined` or non-finite (NaN/Infinity), then clamp into `[min, max]`. This
 * is the single choke point every public numeric option flows through so that
 * hostile input can never reach the Web Audio layer as NaN/Infinity.
 */
function clampNumber(value: number | undefined, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return n < min ? min : n > max ? max : n;
}

/** Validate and copy a caller-supplied tuning, or build the default. */
function normalizeTuning(tuning?: number[]): number[] {
  if (tuning === undefined) return standardTuning();
  if (!Array.isArray(tuning)) {
    throw new TypeError("guzheng-sound: tuning must be an array of MIDI note numbers.");
  }
  if (tuning.length > MAX_STRINGS) {
    throw new RangeError(
      `guzheng-sound: tuning has ${tuning.length} strings; the maximum is ${MAX_STRINGS}.`
    );
  }
  for (const midi of tuning) {
    if (typeof midi !== "number" || !Number.isFinite(midi)) {
      throw new RangeError("guzheng-sound: every tuning entry must be a finite MIDI note number.");
    }
  }
  return tuning.slice();
}

/**
 * True for an `OfflineAudioContext`, which renders on demand via
 * `startRendering()` and must never be `resume()`d before it starts.
 */
function isOfflineContext(ctx: BaseAudioContext): boolean {
  return typeof OfflineAudioContext !== "undefined" && ctx instanceof OfflineAudioContext;
}

/**
 * Render one plucked-string note with the Karplus–Strong algorithm: a burst of
 * filtered noise fed through a decaying comb filter tuned to `freq`.
 */
function makeKarplus(ctx: AudioContext, freq: number, sustainSeconds: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const delayLength = Math.max(2, Math.round(sampleRate / freq));
  const length = Math.floor(sampleRate * sustainSeconds);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const out = buffer.getChannelData(0);
  const delay = new Float32Array(delayLength);
  let last = 0;

  for (let i = 0; i < delayLength; i += 1) {
    const wave = Math.random() * 2 - 1;
    last = 0.55 * last + 0.45 * wave;
    delay[i] = last;
  }

  let index = 0;
  for (let i = 0; i < length; i += 1) {
    const cur = delay[index];
    out[i] = cur;
    const next = delay[(index + 1) % delayLength];
    delay[index] = 0.9975 * 0.5 * (cur + next);
    index = (index + 1) % delayLength;
  }

  const attack = Math.floor(sampleRate * 0.003);
  const fade = Math.floor(sampleRate * 0.06);
  let peak = 0;
  for (let i = 0; i < length; i += 1) {
    let gain = 1;
    if (i < attack) gain = i / attack;
    if (i > length - fade) gain *= (length - i) / fade;
    out[i] *= gain;
    const abs = Math.abs(out[i]);
    if (abs > peak) peak = abs;
  }

  if (peak > 0) {
    const normalize = 0.92 / peak;
    for (let i = 0; i < length; i += 1) out[i] *= normalize;
  }

  return buffer;
}

/** Generate a stereo noise-burst impulse response for the reverb convolver. */
function makeImpulse(ctx: AudioContext, durationSeconds: number, decay: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSeconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return buffer;
}

export default Guzheng;
