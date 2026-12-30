// Zero-dependency Web Audio API tactile sound & subtle haptic feedback

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

function playTone(
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  peakGain = 0.08
) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export function triggerHaptic(ms = 12) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore unsupported environments
    }
  }
}

export function playSaveChime(enabled = true) {
  if (!enabled) return;
  triggerHaptic(14);
  playTone(587.33, 0, 0.14, 'triangle', 0.075); // D5
  playTone(880, 0.08, 0.22, 'sine', 0.085); // A5
}

export function playSettleFanfare(enabled = true) {
  if (!enabled) return;
  triggerHaptic(18);
  playTone(523.25, 0, 0.13, 'triangle', 0.07); // C5
  playTone(659.25, 0.07, 0.15, 'triangle', 0.07); // E5
  playTone(783.99, 0.14, 0.24, 'sine', 0.085); // G5
}

export function playPopTick(enabled = true) {
  if (!enabled) return;
  triggerHaptic(8);
  playTone(680, 0, 0.06, 'sine', 0.04);
}

export function playUndoTone(enabled = true) {
  if (!enabled) return;
  triggerHaptic(10);
  playTone(660, 0, 0.11, 'sine', 0.055);
  playTone(440, 0.07, 0.16, 'sine', 0.055);
}
