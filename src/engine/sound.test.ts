import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playStepAudio, resetAudioChain, resetAudioEngine } from "./sound";

type RecordedOsc = {
  initialFreqs: number[];
  ramps: number[];
};

function installMockAudioContext() {
  const createdOscs: RecordedOsc[] = [];

  class MockAudioParam {
    setValueAtTime = vi.fn();
    linearRampToValueAtTime = vi.fn();
    exponentialRampToValueAtTime = vi.fn();
    cancelScheduledValues = vi.fn();
    setTargetAtTime = vi.fn();
  }

  class MockAudioNode {
    connect = vi.fn();
    disconnect = vi.fn();
  }

  class MockAudioContext {
    currentTime = 0;
    state: AudioContextState = "running";
    destination = new MockAudioNode();
    resume = vi.fn().mockResolvedValue(undefined);
    createDynamicsCompressor = () => ({
      ...new MockAudioNode(),
      threshold: new MockAudioParam(),
      ratio: new MockAudioParam(),
    });
    createGain = () => ({
      ...new MockAudioNode(),
      gain: new MockAudioParam(),
    });
    createDelay = () => ({
      ...new MockAudioNode(),
      delayTime: new MockAudioParam(),
    });
    createBiquadFilter = () => ({
      ...new MockAudioNode(),
      type: "lowpass",
      frequency: new MockAudioParam(),
    });
    createStereoPanner = () => ({
      ...new MockAudioNode(),
      pan: new MockAudioParam(),
    });
    createBuffer = () => ({});
    createBufferSource = () => ({
      ...new MockAudioNode(),
      buffer: null,
      start: vi.fn(),
    });
    createOscillator = () => {
      const record: RecordedOsc = { initialFreqs: [], ramps: [] };
      createdOscs.push(record);
      return {
        ...new MockAudioNode(),
        type: "sine",
        detune: new MockAudioParam(),
        frequency: {
          setValueAtTime: vi.fn((hz: number) => {
            record.initialFreqs.push(hz);
          }),
          exponentialRampToValueAtTime: vi.fn((hz: number) => {
            record.ramps.push(hz);
          }),
        },
        start: vi.fn(),
        stop: vi.fn(),
        onended: null as null | (() => void),
      };
    };
  }

  vi.stubGlobal("AudioContext", MockAudioContext);
  Object.defineProperty(window, "AudioContext", {
    configurable: true,
    writable: true,
    value: MockAudioContext,
  });

  return { createdOscs };
}

describe("Sound & Haptics Engine (Phase 3 Juice)", () => {
  beforeEach(() => {
    resetAudioEngine();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    resetAudioEngine();
  });

  it("plays rising pentatonic scale notes for consecutive gem pickups and capped-flow chains", () => {
    const { createdOscs } = installMockAudioContext();

    const baseOpts = {
      enabled: true,
      hapticsEnabled: false,
      soundscape: "rhodes" as const,
      gridSize: 6 as const,
    };

    const pickGem = (flow: number, inPar: boolean) => {
      const before = createdOscs.length;
      playStepAudio(
        [
          {
            type: "signal",
            at: { x: 2, y: 2 },
            kind: "standard",
            points: 10 * flow,
            potBanked: 0,
            flow,
            inPar,
            overdrive: flow >= 5,
          },
        ],
        baseOpts,
      );
      // First oscillator created for the signal voice is oscA with root frequency
      return createdOscs[before]?.initialFreqs[0] ?? 0;
    };

    const f1 = pickGem(1, false);
    const f2 = pickGem(2, true);
    const f3 = pickGem(3, true);
    const f8 = pickGem(8, true);
    const f9 = pickGem(8, true); // consecutive inPar gem while flow stays capped at x8
    const f10 = pickGem(8, true);

    expect(f1).toBeGreaterThan(0);
    expect(f2).toBeGreaterThan(f1);
    expect(f3).toBeGreaterThan(f2);
    expect(f8).toBeGreaterThan(f3);
    expect(f9).toBeGreaterThan(f8);
    expect(f10).toBeGreaterThan(f9);

    // Resetting audio chain returns to base note on next fresh pickup
    resetAudioChain();
    const fReset = pickGem(1, false);
    expect(fReset).toBe(f1);
  });

  it("plays a sharp signature audio sting when Predictor lands a Read hit", () => {
    const { createdOscs } = installMockAudioContext();
    const vibrateMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: vibrateMock,
    });

    // 1. Outsmart (hit: false) -> gentle shimmer, no Read sting
    playStepAudio(
      [
        {
          type: "read_resolved",
          at: { x: 3, y: 3 },
          predictedAction: "U",
          predictedPos: { x: 3, y: 2 },
          actualAction: "L",
          actualPos: { x: 2, y: 3 },
          hit: false,
          shieldLost: 0,
          potLost: 0,
          bonusPoints: 20,
          bonusToPot: true,
          penaltyPoints: 0,
        },
      ],
      { enabled: true, hapticsEnabled: true, soundscape: "kalimba", gridSize: 6 },
    );

    const outsmartFreqs = createdOscs.flatMap((o) => o.initialFreqs);
    expect(outsmartFreqs).toContain(587.33);
    expect(outsmartFreqs).not.toContain(932.33);

    createdOscs.length = 0;
    vibrateMock.mockClear();

    // 2. Successful Read (hit: true) -> sharp tritone sting (932.33 -> 659.25) + low punch (185 -> 138.59) + haptic
    playStepAudio(
      [
        {
          type: "read_resolved",
          at: { x: 3, y: 2 },
          predictedAction: "U",
          predictedPos: { x: 3, y: 2 },
          actualAction: "U",
          actualPos: { x: 3, y: 2 },
          hit: true,
          shieldLost: 1,
          potLost: 0,
          bonusPoints: 0,
          bonusToPot: false,
          penaltyPoints: 0,
        },
      ],
      { enabled: true, hapticsEnabled: true, soundscape: "kalimba", gridSize: 6 },
    );

    const hitFreqs = createdOscs.flatMap((o) => o.initialFreqs);
    const hitRamps = createdOscs.flatMap((o) => o.ramps);
    expect(hitFreqs).toContain(932.33);
    expect(hitFreqs).toContain(185.0);
    expect(hitRamps).toContain(659.25);
    expect(hitRamps).toContain(138.59);
    expect(vibrateMock).toHaveBeenCalledWith([24, 16, 36]);
  });

  it("triggers a crisp haptic buzz on near-miss graze when hapticsEnabled and respects reduced motion", () => {
    installMockAudioContext();
    const vibrateMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: vibrateMock,
    });

    playStepAudio([{ type: "graze", at: { x: 2, y: 3 }, echoId: 1, points: 5 }], {
      enabled: true,
      hapticsEnabled: true,
      soundscape: "kalimba",
      gridSize: 6,
    });
    expect(vibrateMock).toHaveBeenCalledWith([14, 16, 22]);

    // Respects prefers-reduced-motion
    vibrateMock.mockClear();
    const origMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => {},
      }),
    });

    playStepAudio([{ type: "graze", at: { x: 2, y: 3 }, echoId: 1, points: 5 }], {
      enabled: true,
      hapticsEnabled: true,
      soundscape: "kalimba",
      gridSize: 6,
    });
    expect(vibrateMock).not.toHaveBeenCalled();

    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: origMatchMedia,
    });
  });
});
