// Zero-dependency Web Audio API tactile sound & multi-pattern haptic feedback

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

export function triggerHaptic(pattern: number | number[] = 12) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported environments
    }
  }
}

export function playSaveChime(enabled = true) {
  if (!enabled) return;
  triggerHaptic([14, 28, 24]);
  playTone(587.33, 0, 0.14, 'triangle', 0.075); // D5
  playTone(880, 0.08, 0.22, 'sine', 0.085); // A5
}

export function playMilestoneChime(enabled = true) {
  if (!enabled) return;
  triggerHaptic([15, 30, 15, 30, 38]);
  playTone(523.25, 0, 0.12, 'triangle', 0.07); // C5
  playTone(659.25, 0.07, 0.13, 'triangle', 0.07); // E5
  playTone(783.99, 0.14, 0.15, 'triangle', 0.075); // G5
  playTone(1046.5, 0.21, 0.26, 'sine', 0.085); // C6
}

export function playSettleFanfare(enabled = true) {
  if (!enabled) return;
  triggerHaptic([16, 32, 16, 32, 34]);
  playTone(523.25, 0, 0.13, 'triangle', 0.07); // C5
  playTone(659.25, 0.07, 0.15, 'triangle', 0.07); // E5
  playTone(783.99, 0.14, 0.24, 'sine', 0.085); // G5
}

export function playModalOpenChime(enabled = true) {
  if (!enabled) return;
  triggerHaptic(9);
  playTone(440, 0, 0.07, 'sine', 0.04);
  playTone(554.37, 0.045, 0.09, 'sine', 0.045);
}

export function playPopTick(enabled = true) {
  if (!enabled) return;
  triggerHaptic(8);
  playTone(720, 0, 0.05, 'sine', 0.038);
}

export function playDeleteTone(enabled = true) {
  if (!enabled) return;
  triggerHaptic([22, 20, 10]);
  playTone(349.23, 0, 0.09, 'triangle', 0.05);
  playTone(246.94, 0.06, 0.14, 'sine', 0.05);
}

export function playUndoTone(enabled = true) {
  if (!enabled) return;
  triggerHaptic([18, 24, 12]);
  playTone(660, 0, 0.11, 'sine', 0.055);
  playTone(440, 0.07, 0.16, 'sine', 0.055);
}
