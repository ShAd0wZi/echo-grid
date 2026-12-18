import type { GridSize, Point, StepEvent } from "./echoGrid";
import type { SoundscapeId } from "./storage";

export type SoundOptions = {
  enabled: boolean;
  hapticsEnabled: boolean;
  soundscape: SoundscapeId;
  gridSize?: GridSize;
  gemChain?: number;
};

// D Major Pentatonic spanning D4 -> A6 (warm, resonant, phone-speaker friendly)
const PENTATONIC_HZ = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0, // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0, // A5
  987.77, // B5
  1174.66, // D6
  1318.51, // E6
  1479.98, // F#6
  1760.0, // A6
];

type AudioEngine = {
  ctx: AudioContext;
  master: GainNode;
  echoSend: GainNode;
  ambientGain: GainNode;
  ambientOscs: OscillatorNode[];
};

let engine: AudioEngine | undefined;
let visibilityBound = false;
let signalChainStreak = 0;
let lastSignalFlow = 0;

export function resetAudioChain(): void {
  signalChainStreak = 0;
  lastSignalFlow = 0;
}

export function resetAudioEngine(): void {
  engine = undefined;
  visibilityBound = false;
  resetAudioChain();
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getOrCreateEngine(): AudioEngine | undefined {
  if (typeof window === "undefined") return undefined;
  if (engine) return engine;

  try {
    const AudioCtor =
      window.AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return undefined;

    const ctx = new AudioCtor();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, ctx.currentTime);
    compressor.ratio.setValueAtTime(4, ctx.currentTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.85, ctx.currentTime);

    const echoSend = ctx.createGain();
    echoSend.gain.setValueAtTime(0.32, ctx.currentTime);

    const delay = ctx.createDelay(0.6);
    delay.delayTime.setValueAtTime(0.165, ctx.currentTime);

    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = "lowpass";
    echoFilter.frequency.setValueAtTime(1850, ctx.currentTime);

    const feedback = ctx.createGain();
    feedback.gain.setValueAtTime(0.28, ctx.currentTime);

    echoSend.connect(delay);
    delay.connect(echoFilter);
    echoFilter.connect(feedback);
    feedback.connect(delay);
    echoFilter.connect(master);

    const ambientGain = ctx.createGain();
    ambientGain.gain.setValueAtTime(0, ctx.currentTime);
    ambientGain.connect(master);

    master.connect(compressor);
    compressor.connect(ctx.destination);

    engine = { ctx, master, echoSend, ambientGain, ambientOscs: [] };

    if (!visibilityBound && typeof document !== "undefined") {
      visibilityBound = true;
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && engine && engine.ctx.state !== "running") {
          void engine.ctx.resume().catch(() => {});
        }
      });
    }
    return engine;
  } catch {
    return undefined;
  }
}

export function unlockAudio(): void {
  const audio = getOrCreateEngine();
  if (!audio) return;
  try {
    if (audio.ctx.state !== "running") {
      void audio.ctx.resume().catch(() => {});
    }
    const buffer = audio.ctx.createBuffer(1, 1, 22050);
    const source = audio.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.ctx.destination);
    source.start(0);
  } catch {
    // Audio optional
  }
}

export function setAmbientPad(enabled: boolean): void {
  const audio = getOrCreateEngine();
  if (!audio) return;
  try {
    const now = audio.ctx.currentTime;
    if (enabled) {
      if (audio.ctx.state !== "running") {
        void audio.ctx.resume().catch(() => {});
      }
      if (audio.ambientOscs.length === 0) {
        const filter = audio.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(340, now);
        filter.connect(audio.ambientGain);

        const freqs = [73.42, 110.0, 185.0];
        const gains = [0.45, 0.35, 0.2];
        freqs.forEach((hz, idx) => {
          const osc = audio.ctx.createOscillator();
          const g = audio.ctx.createGain();
          osc.type = idx === 2 ? "sine" : "triangle";
          osc.frequency.setValueAtTime(hz, now);
          g.gain.setValueAtTime(gains[idx] ?? 0.2, now);
          osc.connect(g);
          g.connect(filter);
          osc.start(now);
          audio.ambientOscs.push(osc);
        });
      }
      audio.ambientGain.gain.cancelScheduledValues(now);
      audio.ambientGain.gain.setTargetAtTime(0.035, now, 0.45);
    } else {
      audio.ambientGain.gain.cancelScheduledValues(now);
      audio.ambientGain.gain.setTargetAtTime(0, now, 0.25);
    }
  } catch {
    // ignore
  }
}

function panForPoint(point: Point | undefined, gridSize: GridSize = 6): number {
  if (!point || gridSize <= 1) return 0;
  return ((point.x / (gridSize - 1)) * 2 - 1) * 0.35;
}

function connectPanned(audio: AudioEngine, source: AudioNode, pan: number, sendEcho: number): void {
  let out: AudioNode = source;
  if (typeof audio.ctx.createStereoPanner === "function") {
    const panner = audio.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.5, Math.min(0.5, pan)), audio.ctx.currentTime);
    source.connect(panner);
    out = panner;
  }
  out.connect(audio.master);
  if (sendEcho > 0) {
    const send = audio.ctx.createGain();
    send.gain.setValueAtTime(sendEcho, audio.ctx.currentTime);
    out.connect(send);
    send.connect(audio.echoSend);
  }
}

function playVoice(
  audio: AudioEngine,
  soundscape: SoundscapeId,
  freq: number,
  options: {
    startOffset?: number;
    duration?: number;
    peakGain?: number;
    pan?: number;
    echoAmount?: number;
    glideTo?: number;
  },
): void {
  const now = audio.ctx.currentTime + (options.startOffset ?? 0);
  const duration = options.duration ?? 0.24;
  const peak = options.peakGain ?? 0.11;
  const pan = options.pan ?? 0;
  const echoAmount = options.echoAmount ?? 0.35;

  const env = audio.ctx.createGain();
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(peak, now + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0008, now + duration);
  env.gain.linearRampToValueAtTime(0, now + duration + 0.015);

  const filter = audio.ctx.createBiquadFilter();
  filter.type = "lowpass";

  const oscA = audio.ctx.createOscillator();
  let oscB: OscillatorNode | null = null;
  let gainB: GainNode | null = null;

  if (soundscape === "kalimba") {
    oscA.type = "triangle";
    filter.frequency.setValueAtTime(Math.min(2600, freq * 3.8), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.4), now + duration);
    oscB = audio.ctx.createOscillator();
    gainB = audio.ctx.createGain();
    oscB.type = "sine";
    oscB.frequency.setValueAtTime(freq * 2.756, now);
    gainB.gain.setValueAtTime(0.18, now);
    gainB.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.055, duration * 0.4));
  } else if (soundscape === "rhodes") {
    oscA.type = "sine";
    filter.frequency.setValueAtTime(1450, now);
    oscB = audio.ctx.createOscillator();
    gainB = audio.ctx.createGain();
    oscB.type = "triangle";
    oscB.frequency.setValueAtTime(freq * 2, now);
    oscB.detune.setValueAtTime(5, now);
    gainB.gain.setValueAtTime(0.22, now);
    gainB.gain.exponentialRampToValueAtTime(0.002, now + duration * 0.7);
  } else if (soundscape === "marimba") {
    oscA.type = "sine";
    filter.frequency.setValueAtTime(3600, now);
    oscB = audio.ctx.createOscillator();
    gainB = audio.ctx.createGain();
    oscB.type = "sine";
    oscB.frequency.setValueAtTime(freq * 2, now);
    gainB.gain.setValueAtTime(0.32, now);
    gainB.gain.exponentialRampToValueAtTime(0.001, now + duration * 0.85);
  } else {
    oscA.type = "sawtooth";
    filter.frequency.setValueAtTime(Math.min(1800, freq * 2.8), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 0.9), now + duration);
    oscB = audio.ctx.createOscillator();
    gainB = audio.ctx.createGain();
    oscB.type = "triangle";
    oscB.frequency.setValueAtTime(freq * 0.5, now);
    gainB.gain.setValueAtTime(0.35, now);
  }

  oscA.frequency.setValueAtTime(freq, now);
  if (options.glideTo) {
    oscA.frequency.exponentialRampToValueAtTime(options.glideTo, now + duration * 0.85);
  }

  oscA.connect(filter);
  if (oscB && gainB) {
    oscB.connect(gainB);
    gainB.connect(filter);
  }
  filter.connect(env);
  connectPanned(audio, env, pan, echoAmount);

  oscA.start(now);
  oscA.stop(now + duration + 0.02);
  oscA.onended = () => {
    try {
      oscA.disconnect();
      filter.disconnect();
      env.disconnect();
    } catch {
      // ignore
    }
  };

  if (oscB) {
    oscB.start(now);
    oscB.stop(now + duration + 0.02);
    oscB.onended = () => {
      try {
        oscB?.disconnect();
        gainB?.disconnect();
      } catch {
        // ignore
      }
    };
  }
}

export function triggerHaptic(pattern: number | number[], enabled: boolean): void {
  if (!enabled || prefersReducedMotion()) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // iOS has no vibration API
  }
}

export function playSecretFanfare(soundscape: SoundscapeId, enabled = true): void {
  if (!enabled) return;
  unlockAudio();
  const audio = getOrCreateEngine();
  if (!audio) return;
  [587.33, 739.99, 880.0, 987.77, 1174.66].forEach((hz, idx) => {
    playVoice(audio, soundscape, hz, {
      startOffset: idx * 0.065,
      duration: 0.42,
      peakGain: 0.095,
      pan: (idx - 2) * 0.14,
      echoAmount: 0.72,
    });
  });
}

export function playStepAudio(events: StepEvent[], options: SoundOptions): void {
  if (!options.enabled && !options.hapticsEnabled) return;
  const audio = options.enabled ? getOrCreateEngine() : undefined;
  if (audio && audio.ctx.state !== "running") {
    void audio.ctx.resume().catch(() => {});
  }

  const size = options.gridSize ?? 6;
  const hasMajor = events.some(
    (e) =>
      e.type === "signal" ||
      e.type === "death" ||
      e.type === "shield_break" ||
      e.type === "echo_clear" ||
      e.type === "secret" ||
      (e.type === "read_resolved" && e.hit),
  );

  for (const event of events) {
    switch (event.type) {
      case "move": {
        if (!hasMajor && audio) {
          const degree = (event.to.x + event.to.y) % 5;
          const base = (PENTATONIC_HZ[degree] ?? 293.66) * 0.5;
          playVoice(audio, options.soundscape, base, {
            duration: 0.065,
            peakGain: 0.048,
            pan: panForPoint(event.to, size),
            echoAmount: 0.06,
            glideTo: base * 0.88,
          });
        }
        break;
      }
      case "pulse": {
        if (!hasMajor && audio) {
          playVoice(audio, options.soundscape, 220, {
            duration: 0.14,
            peakGain: 0.055,
            pan: panForPoint(event.at, size),
            echoAmount: 0.25,
          });
          playVoice(audio, options.soundscape, 329.63, {
            startOffset: 0.03,
            duration: 0.15,
            peakGain: 0.035,
            pan: panForPoint(event.at, size),
            echoAmount: 0.28,
          });
        }
        triggerHaptic(8, options.hapticsEnabled);
        break;
      }
      case "graze": {
        if (audio) {
          playVoice(audio, options.soundscape, 739.99, {
            startOffset: 0.025,
            duration: 0.16,
            peakGain: 0.065,
            pan: panForPoint(event.at, size),
            echoAmount: 0.45,
          });
        }
        triggerHaptic([14, 16, 22], options.hapticsEnabled);
        break;
      }
      case "signal": {
        if (event.inPar) {
          signalChainStreak =
            event.flow > lastSignalFlow
              ? Math.max(signalChainStreak + 1, event.flow)
              : signalChainStreak + 1;
        } else {
          signalChainStreak = Math.max(1, event.flow);
        }
        lastSignalFlow = event.flow;

        if (audio) {
          const effectiveStep = options.gemChain ?? Math.max(event.flow, signalChainStreak);
          const noteIdx = Math.min(PENTATONIC_HZ.length - 1, Math.max(0, effectiveStep - 1));
          const root = PENTATONIC_HZ[noteIdx] ?? 440;
          const pan = panForPoint(event.at, size);
          playVoice(audio, options.soundscape, root, {
            duration: event.kind === "prism" ? 0.42 : 0.26,
            peakGain: 0.12,
            pan,
            echoAmount: event.kind === "prism" ? 0.65 : 0.42,
          });
          if (event.inPar) {
            playVoice(audio, options.soundscape, root * 1.25, {
              startOffset: 0.055,
              duration: 0.24,
              peakGain: 0.075,
              pan,
              echoAmount: 0.48,
            });
          }
          if (event.overdrive) {
            playVoice(audio, options.soundscape, root * 2, {
              startOffset: 0.09,
              duration: 0.28,
              peakGain: 0.055,
              pan,
              echoAmount: 0.6,
            });
          }
          if (event.kind === "prism") {
            [587.33, 739.99, 880.0, 1108.73].forEach((hz, idx) => {
              playVoice(audio, options.soundscape, hz, {
                startOffset: 0.04 + idx * 0.045,
                duration: 0.45,
                peakGain: 0.085,
                pan: (idx - 1.5) * 0.15,
                echoAmount: 0.7,
              });
            });
          }
        }
        triggerHaptic(event.kind === "prism" ? [15, 20, 28] : 16, options.hapticsEnabled);
        break;
      }
      case "echo_spawn": {
        if (audio) {
          const pan = panForPoint(event.at, size);
          if (event.kind === "inverse") {
            // Reversed rising eerie fifth
            playVoice(audio, options.soundscape, 164.81, {
              startOffset: hasMajor ? 0.06 : 0,
              duration: 0.32,
              peakGain: 0.085,
              pan,
              echoAmount: 0.52,
              glideTo: 246.94,
            });
          } else if (event.kind === "swift") {
            // Crisp double-beat tempo tap
            playVoice(audio, options.soundscape, 329.63, {
              duration: 0.12,
              peakGain: 0.075,
              pan,
              echoAmount: 0.35,
            });
            playVoice(audio, options.soundscape, 493.88, {
              startOffset: 0.07,
              duration: 0.18,
              peakGain: 0.08,
              pan,
              echoAmount: 0.48,
            });
          } else {
            playVoice(audio, options.soundscape, 146.83, {
              startOffset: hasMajor ? 0.06 : 0,
              duration: 0.34,
              peakGain: 0.085,
              pan,
              echoAmount: 0.45,
            });
            playVoice(audio, options.soundscape, 220.0, {
              startOffset: hasMajor ? 0.1 : 0.04,
              duration: 0.3,
              peakGain: 0.055,
              pan,
              echoAmount: 0.45,
            });
          }
        }
        triggerHaptic([10, 18, 10], options.hapticsEnabled);
        break;
      }
      case "monolith_spawn": {
        if (audio) {
          const pan = panForPoint(event.at, size);
          playVoice(audio, options.soundscape, 110.0, {
            duration: 0.28,
            peakGain: 0.085,
            pan,
            echoAmount: 0.32,
            glideTo: 98.0,
          });
        }
        triggerHaptic(14, options.hapticsEnabled);
        break;
      }
      case "phase_shift": {
        if (audio) {
          [293.66, 440.0, 587.33].forEach((hz, idx) => {
            playVoice(audio, options.soundscape, hz, {
              startOffset: 0.08 + idx * 0.055,
              duration: 0.36,
              peakGain: 0.075,
              echoAmount: 0.58,
            });
          });
        }
        break;
      }
      case "chapter_clear":
      case "secret": {
        playSecretFanfare(options.soundscape, options.enabled);
        triggerHaptic([18, 22, 18, 22, 30], options.hapticsEnabled);
        break;
      }
      case "shield_gain": {
        if (audio) {
          [440, 587.33, 739.99].forEach((hz, idx) => {
            playVoice(audio, options.soundscape, hz, {
              startOffset: 0.05 + idx * 0.04,
              duration: 0.26,
              peakGain: 0.075,
              echoAmount: 0.5,
            });
          });
        }
        break;
      }
      case "read_resolved": {
        if (event.hit) {
          if (audio) {
            const pan = panForPoint(event.at, size);
            playVoice(audio, options.soundscape, 932.33, {
              duration: 0.14,
              peakGain: 0.13,
              pan,
              echoAmount: 0.45,
              glideTo: 659.25,
            });
            playVoice(audio, options.soundscape, 185.0, {
              startOffset: 0.04,
              duration: 0.28,
              peakGain: 0.125,
              pan,
              echoAmount: 0.52,
              glideTo: 138.59,
            });
          }
          triggerHaptic([24, 16, 36], options.hapticsEnabled);
        } else if (audio && !hasMajor) {
          const pan = panForPoint(event.at, size);
          playVoice(audio, options.soundscape, 587.33, {
            duration: 0.15,
            peakGain: 0.065,
            pan,
            echoAmount: 0.38,
            glideTo: 880.0,
          });
        }
        break;
      }
      case "shield_break":
      case "zen_phase": {
        if (event.type === "shield_break") {
          resetAudioChain();
        }
        if (audio) {
          const pan = panForPoint(event.at, size);
          playVoice(audio, options.soundscape, 369.99, {
            duration: 0.3,
            peakGain: 0.095,
            pan,
            echoAmount: 0.55,
            glideTo: 293.66,
          });
          playVoice(audio, options.soundscape, 587.33, {
            startOffset: 0.04,
            duration: 0.32,
            peakGain: 0.06,
            pan,
            echoAmount: 0.6,
            glideTo: 440.0,
          });
        }
        triggerHaptic([22, 18, 22], options.hapticsEnabled);
        break;
      }
      case "death": {
        resetAudioChain();
        if (audio) {
          [293.66, 220.0, 146.83].forEach((hz, idx) => {
            playVoice(audio, options.soundscape, hz, {
              startOffset: idx * 0.075,
              duration: 0.48,
              peakGain: 0.095,
              pan: panForPoint(event.at, size),
              echoAmount: 0.55,
              glideTo: hz * 0.96,
            });
          });
        }
        triggerHaptic([35, 25, 55], options.hapticsEnabled);
        break;
      }
      default:
        break;
    }
  }
}

export function playWallBump(options: SoundOptions, at?: Point): void {
  if (options.enabled) {
    const audio = getOrCreateEngine();
    if (audio) {
      playVoice(audio, options.soundscape, 185, {
        duration: 0.07,
        peakGain: 0.06,
        pan: panForPoint(at, options.gridSize ?? 6),
        echoAmount: 0,
        glideTo: 120,
      });
    }
  }
  triggerHaptic(8, options.hapticsEnabled);
}

export function playRewindAudio(options: SoundOptions): void {
  if (options.enabled) {
    const audio = getOrCreateEngine();
    if (audio) {
      playVoice(audio, options.soundscape, 440, {
        duration: 0.16,
        peakGain: 0.07,
        echoAmount: 0.35,
        glideTo: 587.33,
      });
    }
  }
  triggerHaptic(12, options.hapticsEnabled);
}

export function playPreviewChime(soundscape: SoundscapeId): void {
  unlockAudio();
  const audio = getOrCreateEngine();
  if (!audio) return;
  [293.66, 369.99, 440.0, 587.33].forEach((hz, idx) => {
    playVoice(audio, soundscape, hz, {
      startOffset: idx * 0.07,
      duration: 0.28,
      peakGain: 0.09,
      pan: (idx - 1.5) * 0.14,
      echoAmount: 0.5,
    });
  });
}
