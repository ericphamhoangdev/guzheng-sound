import { MockAudioContext, resetAudioContexts } from "./helpers/mock-audio.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import { Guzheng } from "../dist/esm/index.js";

const light = { reverb: false, sustainSeconds: 0.1 };

beforeEach(() => resetAudioContexts());

test("tremolo re-plucks on its interval and stops on demand", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const gz = new Guzheng(light);

  let plucks = 0;
  const original = gz.pluck.bind(gz);
  t.mock.method(gz, "pluck", (...args) => {
    plucks += 1;
    return original(...args);
  });

  const roll = gz.tremolo(0, { intervalMs: 50 });
  assert.equal(plucks, 1, "fires immediately");
  assert.equal(roll.active, true);

  t.mock.timers.tick(160); // 3 more ticks
  assert.equal(plucks, 4);

  roll.stop();
  assert.equal(roll.active, false);
  t.mock.timers.tick(500);
  assert.equal(plucks, 4, "no more plucks after stop");
  gz.dispose();
});

test("durationMs stops the roll automatically", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const gz = new Guzheng(light);
  const roll = gz.tremolo(0, { intervalMs: 50, durationMs: 120 });
  assert.equal(roll.active, true);
  t.mock.timers.tick(130);
  assert.equal(roll.active, false, "auto-stopped at durationMs");
  gz.dispose();
});

test("dispose() stops every active tremolo timer (blocker regression)", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const gz = new Guzheng(light);

  let plucks = 0;
  const original = gz.pluck.bind(gz);
  t.mock.method(gz, "pluck", (...args) => {
    plucks += 1;
    return original(...args);
  });

  const a = gz.tremolo(0, { intervalMs: 40 }); // indefinite rolls
  const b = gz.tremolo(1, { intervalMs: 40 });
  const initial = plucks; // two immediate plucks
  assert.equal(a.active && b.active, true);

  gz.dispose();
  assert.equal(a.active, false);
  assert.equal(b.active, false);

  // The whole point: no timer may tick after disposal.
  t.mock.timers.tick(1000);
  assert.equal(plucks, initial, "no plucks after dispose");
});

test("intervalMs is floored so a hostile value cannot busy-loop", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const gz = new Guzheng(light);
  let plucks = 0;
  const original = gz.pluck.bind(gz);
  t.mock.method(gz, "pluck", (...args) => {
    plucks += 1;
    return original(...args);
  });
  const roll = gz.tremolo(0, { intervalMs: 0 }); // clamped up to the 20ms floor
  plucks = 0;
  t.mock.timers.tick(100);
  // At a 20ms floor, 100ms yields at most ~5 ticks — not thousands.
  assert.ok(plucks <= 6, `expected a floored cadence, saw ${plucks}`);
  roll.stop();
  gz.dispose();
});
