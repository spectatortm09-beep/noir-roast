let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Разблокирует AudioContext после первого клика пользователя.
 */
export function unlockAudio() {
  getAudioContext();
}

/**
 * Приятный двойной колокольчик через Web Audio API (без внешних mp3).
 */
export function playNewOrderChime() {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [
    { freq: 880, start: 0, duration: 0.35, gain: 0.14 },
    { freq: 1174.66, start: 0.18, duration: 0.55, gain: 0.16 },
  ];

  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    const overtone = ctx.createOscillator();
    const overtoneGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(note.freq, now + note.start);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(note.freq * 2, now + note.start);

    gainNode.gain.setValueAtTime(0.0001, now + note.start);
    gainNode.gain.exponentialRampToValueAtTime(note.gain, now + note.start + 0.018);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

    overtoneGain.gain.setValueAtTime(0.0001, now + note.start);
    overtoneGain.gain.exponentialRampToValueAtTime(note.gain * 0.25, now + note.start + 0.015);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration * 0.6);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    overtone.connect(overtoneGain);
    overtoneGain.connect(ctx.destination);

    osc.start(now + note.start);
    osc.stop(now + note.start + note.duration + 0.05);
    overtone.start(now + note.start);
    overtone.stop(now + note.start + note.duration + 0.05);
  }
}
