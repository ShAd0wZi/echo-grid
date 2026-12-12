export type Sound = 'move' | 'target' | 'echo' | 'death' | 'bump';
let context: AudioContext | undefined;
export function unlockAudio(): void {
  try {
    const Audio = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Audio) context ??= new Audio();
    if (context?.state === 'suspended') void context.resume().catch(() => {});
  } catch { /* Audio is optional. */ }
}
export function playSound(sound: Sound, muted: boolean): void {
  if (muted || !context) return;
  const spec = { move: [180, 80, 0.045], target: [520, 1100, 0.16], echo: [95, 38, 0.24], death: [130, 20, 0.22], bump: [65, 45, 0.045] }[sound];
  const [start = 180, end = 80, duration = 0.05] = spec;
  try {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = sound === 'death' || sound === 'echo' ? 'sawtooth' : 'sine';
    oscillator.frequency.setValueAtTime(start, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(end, context.currentTime + duration);
    gain.gain.setValueAtTime(0.065, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
    oscillator.connect(gain); gain.connect(context.destination);
    oscillator.start(); oscillator.stop(context.currentTime + duration);
  } catch { /* Silent fallback for restricted devices. */ }
}
export function vibrate(pattern: number | number[]): void {
  try { navigator.vibrate?.(pattern); } catch { /* iOS has no vibration support. */ }
}
