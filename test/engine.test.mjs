import { MockAudioContext, resetAudioContexts } from "./helpers/mock-audio.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import { Guzheng } from "../dist/esm/index.js";

// Keep buffers tiny and skip the reverb impulse unless a test needs it.
const light = { reverb: false, sustainSeconds: 0.1 };

beforeEach(() => resetAudioContexts());

test("isSupported reflects the presence of AudioContext", () => {
  assert.equal(Guzheng.isSupported(), true);
});

test("constructor lazily creates its own context on first sound", () => {
  const gz = new Guzheng(light);
  assert.equal(MockAudioContext.instances.length, 0, "no context before first sound");
  const voice = gz.pluck(0);
  assert.ok(voice, "pluck returns a Voice");
  assert.equal(MockAudioContext.instances.length, 1, "context created lazily");
  gz.dispose();
});

test("a supplied external context is used and never created twice", () => {
  const ctx = new MockAudioContext();
  const gz = new Guzheng({ ...light, audioContext: ctx });
  assert.equal(MockAudioContext.instances.length, 1);
  gz.pluck(0);
  assert.equal(MockAudioContext.instances.length, 1, "no extra context spun up");
  assert.equal(gz.context, ctx);
  gz.dispose();
});

test("pluck ignores out-of-range and non-integer indices", () => {
  const gz = new Guzheng(light);
  assert.equal(gz.pluck(-1), null);
  assert.equal(gz.pluck(21), null);
  assert.equal(gz.pluck(1.5), null);
  assert.equal(gz.pluck(NaN), null);
  assert.equal(gz.pluck(Infinity), null);
  assert.ok(gz.pluck(0));
  assert.ok(gz.pluck(20));
  gz.dispose();
});

test("hostile numeric options never crash pluck", () => {
  const gz = new Guzheng(light);
  assert.ok(gz.pluck(0, { velocity: NaN }));
  assert.ok(gz.pluck(0, { velocity: Infinity }));
  assert.ok(gz.pluck(0, { velocity: -10 }));
  assert.ok(gz.pluck(0, { bend: Infinity }));
  assert.ok(gz.pluck(0, { bendCents: NaN }));
  assert.ok(gz.pluck(0, { transpose: NaN }));
  assert.ok(gz.pluck(0, { when: NaN }));
  assert.ok(gz.pluck(0, { when: -5 }));
  assert.ok(gz.pluck(0, { vibrato: { rateHz: Infinity, depthCents: NaN } }));
  gz.dispose();
});

test("sustainSeconds is clamped so buffers stay bounded and non-empty", () => {
  const huge = new Guzheng({ reverb: false, sustainSeconds: 1e9 });
  assert.ok(Math.abs(huge.pluck(0).source.buffer.duration - 30) < 0.01, "capped at 30s");
  huge.dispose();

  const tiny = new Guzheng({ reverb: false, sustainSeconds: -5 });
  assert.ok(tiny.pluck(0).source.buffer.duration > 0, "never zero-length");
  assert.ok(tiny.pluck(0).source.buffer.duration < 1, "floored to the minimum");
  tiny.dispose();
});

test("constructor validates a supplied tuning", () => {
  assert.throws(() => new Guzheng({ tuning: [60, NaN, 64] }), RangeError);
  assert.throws(() => new Guzheng({ tuning: new Array(1000).fill(60) }), RangeError);
  assert.throws(() => new Guzheng({ tuning: "nope" }), TypeError);
  const gz = new Guzheng({ ...light, tuning: [60, 62] });
  assert.equal(gz.stringCount, 2);
  gz.dispose();
});

test("glissando rejects non-finite bounds and stays within range", () => {
  const gz = new Guzheng(light);
  assert.throws(() => gz.glissando(0, Infinity), RangeError);
  assert.throws(() => gz.glissando(NaN, 5), RangeError);

  const up = gz.glissando(0, 20);
  assert.equal(up.length, 21, "one voice per string, inclusive");

  // Wildly out-of-range endpoints clamp instead of looping unbounded.
  const clamped = gz.glissando(-100, 100);
  assert.equal(clamped.length, 21);

  const down = gz.glissando(4, 0);
  assert.equal(down.length, 5);
  gz.dispose();
});

test("dispose closes an owned context and is permanent", () => {
  const gz = new Guzheng(light);
  gz.pluck(0);
  const owned = MockAudioContext.instances[0];
  gz.dispose();
  assert.equal(owned.closed, true, "owned context is closed");
  assert.equal(gz.isDisposed, true);
  // A disposed instance must not resurrect itself with a fresh context.
  assert.throws(() => gz.pluck(0), /disposed/);
  assert.throws(() => gz.context, /disposed/);
  assert.equal(MockAudioContext.instances.length, 1, "no new context after dispose");
  gz.dispose(); // idempotent
});

test("dispose leaves an externally-owned context open but still unusable", () => {
  const ctx = new MockAudioContext();
  const gz = new Guzheng({ ...light, audioContext: ctx });
  gz.pluck(0);
  gz.dispose();
  assert.equal(ctx.closed, false, "external context is not closed");
  // Fix for the ownership bug: no new internal context can be created afterwards.
  assert.throws(() => gz.pluck(0), /disposed/);
  assert.equal(MockAudioContext.instances.length, 1);
});

test("Voice bend/release/stop are safe to call", () => {
  const gz = new Guzheng(light);
  const voice = gz.pluck(0);
  assert.doesNotThrow(() => voice.bend(1));
  assert.doesNotThrow(() => voice.release(0.1));
  assert.doesNotThrow(() => voice.stop()); // already released
  gz.dispose();
});

test("reverb path builds without error", () => {
  const gz = new Guzheng({ reverb: true, reverbMix: 5, sustainSeconds: 0.1 }); // mix clamped
  assert.ok(gz.pluck(10));
  gz.dispose();
});
