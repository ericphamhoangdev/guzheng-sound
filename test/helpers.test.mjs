import "./helpers/mock-audio.mjs";
import test from "node:test";
import assert from "node:assert/strict";

import { standardTuning, midiToFrequency, noteToMidi } from "../dist/esm/index.js";

test("standardTuning builds the default 21-string D-pentatonic ladder", () => {
  const tuning = standardTuning();
  assert.equal(tuning.length, 21);
  assert.equal(tuning[0], 38); // D2
  // First pentatonic group: D E F# A B relative to root 38.
  assert.deepEqual(tuning.slice(0, 5), [38, 40, 42, 45, 47]);
  // One octave up at index 5.
  assert.equal(tuning[5], 50);
});

test("standardTuning honours custom size and root", () => {
  const tuning = standardTuning(5, 60); // middle C
  assert.deepEqual(tuning, [60, 62, 64, 67, 69]);
  assert.deepEqual(standardTuning(0), []);
});

test("standardTuning rejects non-finite / non-integer / oversized counts", () => {
  // The whole point: standardTuning(Infinity) must not loop forever.
  assert.throws(() => standardTuning(Infinity), RangeError);
  assert.throws(() => standardTuning(NaN), RangeError);
  assert.throws(() => standardTuning(-1), RangeError);
  assert.throws(() => standardTuning(2.5), RangeError);
  assert.throws(() => standardTuning(1_000_000), RangeError);
  assert.throws(() => standardTuning(21, Infinity), RangeError);
  assert.throws(() => standardTuning(21, NaN), RangeError);
});

test("midiToFrequency anchors A4 = 440 Hz", () => {
  assert.equal(midiToFrequency(69), 440);
  assert.ok(Math.abs(midiToFrequency(60) - 261.6255653) < 1e-4); // middle C
  assert.ok(midiToFrequency(81) > midiToFrequency(69)); // higher = higher
});

test("noteToMidi parses scientific pitch and rejects garbage", () => {
  assert.equal(noteToMidi("A4"), 69);
  assert.equal(noteToMidi("C-1"), 0);
  assert.equal(noteToMidi("F#3"), 54);
  assert.equal(noteToMidi("Bb2"), 46);
  assert.equal(noteToMidi("  D4  "), 62); // trims whitespace
  assert.equal(noteToMidi("H4"), null);
  assert.equal(noteToMidi("nonsense"), null);
  assert.equal(noteToMidi(""), null);
});
