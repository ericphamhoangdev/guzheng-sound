// A minimal, dependency-free mock of the slice of the Web Audio API that
// guzheng-sound touches, so the engine can be unit-tested under plain Node.
// Importing this module installs the mock globals as a side effect.

class MockAudioParam {
  constructor(value = 0) {
    this.value = value;
  }
  setValueAtTime(v) {
    this.value = v;
    return this;
  }
  linearRampToValueAtTime(v) {
    this.value = v;
    return this;
  }
  exponentialRampToValueAtTime(v) {
    this.value = v;
    return this;
  }
  setTargetAtTime() {
    return this;
  }
  cancelScheduledValues() {
    return this;
  }
}

class MockNode {
  connect(target) {
    return target; // enable a.connect(b).connect(c) chaining
  }
  disconnect() {}
}

class MockGainNode extends MockNode {
  constructor() {
    super();
    this.gain = new MockAudioParam(1);
  }
}

class MockConvolverNode extends MockNode {
  constructor() {
    super();
    this.buffer = null;
  }
}

class MockCompressorNode extends MockNode {
  constructor() {
    super();
    this.threshold = new MockAudioParam();
    this.knee = new MockAudioParam();
    this.ratio = new MockAudioParam();
    this.attack = new MockAudioParam();
    this.release = new MockAudioParam();
  }
}

class MockOscillatorNode extends MockNode {
  constructor() {
    super();
    this.frequency = new MockAudioParam();
    this.started = false;
    this.stopped = false;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
}

class MockBufferSourceNode extends MockNode {
  constructor() {
    super();
    this.buffer = null;
    this.detune = new MockAudioParam(0);
    this.playbackRate = new MockAudioParam(1);
    this.onended = null;
    this.started = false;
    this.stopped = false;
  }
  start() {
    this.started = true;
  }
  stop() {
    if (this.stopped) throw new Error("cannot stop a source twice");
    this.stopped = true;
  }
}

class MockAudioBuffer {
  constructor(numberOfChannels, length, sampleRate) {
    this.numberOfChannels = numberOfChannels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this._channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }
  getChannelData(channel) {
    return this._channels[channel];
  }
}

class MockBaseAudioContext {
  constructor(sampleRate = 44100) {
    this.sampleRate = sampleRate;
    this._t = 0;
    this.destination = new MockNode();
    this.state = "running";
  }
  get currentTime() {
    return this._t;
  }
  createGain() {
    return new MockGainNode();
  }
  createBufferSource() {
    return new MockBufferSourceNode();
  }
  createConvolver() {
    return new MockConvolverNode();
  }
  createDynamicsCompressor() {
    return new MockCompressorNode();
  }
  createOscillator() {
    return new MockOscillatorNode();
  }
  createBuffer(numberOfChannels, length, sampleRate) {
    if (!Number.isInteger(length) || length <= 0) {
      throw new Error(`invalid buffer length: ${length}`);
    }
    return new MockAudioBuffer(numberOfChannels, length, sampleRate);
  }
}

export class MockAudioContext extends MockBaseAudioContext {
  constructor(options) {
    super(options?.sampleRate ?? 44100);
    this.closed = false;
    this.resumeCount = 0;
    MockAudioContext.instances.push(this);
  }
  resume() {
    this.resumeCount += 1;
    this.state = "running";
    return Promise.resolve();
  }
  close() {
    this.closed = true;
    this.state = "closed";
    return Promise.resolve();
  }
}
MockAudioContext.instances = [];

export class MockOfflineAudioContext extends MockBaseAudioContext {
  constructor(numberOfChannels = 2, length = 44100, sampleRate = 44100) {
    super(sampleRate);
    this.state = "suspended";
    this._length = length;
    this._channels = numberOfChannels;
  }
  startRendering() {
    return Promise.resolve(new MockAudioBuffer(this._channels, this._length, this.sampleRate));
  }
  resume() {
    return Promise.resolve();
  }
}

export function resetAudioContexts() {
  MockAudioContext.instances = [];
}

// Install as globals so the engine's `globalThis.AudioContext` lookups resolve.
globalThis.AudioContext = MockAudioContext;
globalThis.OfflineAudioContext = MockOfflineAudioContext;
