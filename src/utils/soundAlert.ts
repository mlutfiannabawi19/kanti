let sharedAudioCtx: AudioContext | null = null;

/**
 * Memainkan notifikasi suara bel dua nada saat pesanan QR baru masuk ke antrian kasir.
 */
export function playNewOrderChime(): boolean {
  if (typeof window === 'undefined') return false;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;

  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }

    const now = sharedAudioCtx.currentTime;
    const tones = [
      { freq: 880, start: now, duration: 0.14 },
      { freq: 1174.66, start: now + 0.16, duration: 0.24 },
    ];

    for (const tone of tones) {
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(tone.freq, tone.start);

      gain.gain.setValueAtTime(0.001, tone.start);
      gain.gain.exponentialRampToValueAtTime(0.22, tone.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, tone.start + tone.duration);

      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(tone.start);
      osc.stop(tone.start + tone.duration + 0.02);
    }

    return true;
  } catch {
    return false;
  }
}
