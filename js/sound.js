// Small beeps for the canvas games and menus. Nova Squadron has its own sounds.
const Sound = (() => {
  const KEY = 'iot-arcade-sound';
  let audio = null;
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* default on */ }

  // browsers only allow sound after a key press or click
  const unlock = () => {
    try {
      audio = audio || new AudioContext();
      if (audio.state === 'suspended') audio.resume();
    } catch { audio = null; }
  };
  addEventListener('keydown', unlock);
  addEventListener('pointerdown', unlock);

  function tone(from, to, dur, type = 'square', volume = 0.04) {
    if (!on || !audio) return;
    const t = audio.currentTime, osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  return {
    get on() { return on; },
    toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* not kept */ }
      this.select();
    },
    move: () => tone(440, 440, 0.05),
    select: () => tone(660, 990, 0.1),
    hop: () => tone(300, 600, 0.09, 'triangle', 0.08),
    point: () => tone(880, 1320, 0.12),
    draw: () => tone(520, 520, 0.25, 'sawtooth', 0.07),
    bad: () => tone(220, 60, 0.35, 'sawtooth', 0.08),
  };
})();
