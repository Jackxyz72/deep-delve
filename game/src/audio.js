// Sound: every effect is synthesised on the spot, so the game ships no audio
// files at all. The context opens on the first click; a bed of wind, drone,
// drips and rumble follows the stratum. Every call is a no-op when the browser
// has no audio, or the context is still locked.

import { stratumAt } from './config.js';

// Per-stratum ambient mix: wind, drone, rumble, drip chance.
const BED = {
  'Topsoil Meadows': { wind: 0.055, drone: 0.012, rumble: 0, drip: 0 },
  'Sunstone Clay': { wind: 0.03, drone: 0.032, rumble: 0.005, drip: 0.3 },
  'The Darkdeep': { wind: 0.004, drone: 0.055, rumble: 0.012, drip: 0.85 },
  'Crystal Hollows': { wind: 0, drone: 0.05, rumble: 0.016, drip: 1 },
  'The Magma Heart': { wind: 0, drone: 0.042, rumble: 0.075, drip: 0.25 },
};

export function createAudio() {
  let ctx = null;
  let master = null;
  let bed = null;
  let dripChance = 0;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') {
        const resumed = ctx.resume();
        if (resumed && resumed.catch) resumed.catch(() => {});
      }
      return ctx;
    }
    try {
      const Ctor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!Ctor) return null;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 0.85;
      master.connect(ctx.destination);
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function tone({ freq, to, dur = 0.18, type = 'sine', gain = 0.12, delay = 0 }) {
    const audio = ensure();
    if (!audio) return;
    const start = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + dur);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(amp).connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  function noise({ dur = 0.2, gain = 0.12, cutoff = 900, delay = 0, highpass = 0 }) {
    const audio = ensure();
    if (!audio) return;
    const frames = Math.floor(audio.sampleRate * dur);
    const buffer = audio.createBuffer(1, frames, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2;
    const src = audio.createBufferSource();
    src.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const amp = audio.createGain();
    amp.gain.value = gain;
    if (highpass > 0) {
      const hp = audio.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = highpass;
      src.connect(hp).connect(filter).connect(amp).connect(master);
    } else {
      src.connect(filter).connect(amp).connect(master);
    }
    src.start(audio.currentTime + delay);
  }

  /** A looping noise buffer; brown noise is soft and low, white is airy. */
  function loopNoise(seconds, brown) {
    const audio = ensure();
    if (!audio) return null;
    const frames = Math.floor(audio.sampleRate * seconds);
    const buffer = audio.createBuffer(1, frames, audio.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < frames; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = brown ? Math.max(-1, Math.min(1, last * 3.2)) : white * 0.5;
    }
    // Taper the seam so the loop does not click every few seconds.
    const edge = Math.min(512, frames >> 3);
    for (let i = 0; i < edge; i += 1) {
      const t = i / edge;
      data[i] *= t;
      data[frames - 1 - i] *= t;
    }
    const src = audio.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  function buildBed() {
    const audio = ensure();
    if (!audio) return null;
    const wind = audio.createBiquadFilter();
    wind.type = 'bandpass';
    wind.frequency.value = 520;
    wind.Q.value = 0.55;
    const windGain = audio.createGain();
    windGain.gain.value = 0;
    loopNoise(3.1, false).connect(wind).connect(windGain).connect(master);

    const droneGain = audio.createGain();
    droneGain.gain.value = 0;
    const droneFilter = audio.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 240;
    droneFilter.connect(droneGain).connect(master);
    [52, 39, 78].forEach((freq, i) => {
      const osc = audio.createOscillator();
      osc.type = i === 1 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      const mix = audio.createGain();
      mix.gain.value = i === 2 ? 0.25 : 0.7;
      osc.connect(mix).connect(droneFilter);
      osc.start();
    });

    const rumble = audio.createBiquadFilter();
    rumble.type = 'lowpass';
    rumble.frequency.value = 95;
    const rumbleGain = audio.createGain();
    rumbleGain.gain.value = 0;
    loopNoise(2.7, true).connect(rumble).connect(rumbleGain).connect(master);

    return { windGain, droneGain, rumbleGain };
  }

  function setAmbient(depth = 0) {
    const audio = ensure();
    if (!audio) return;
    if (!bed) bed = buildBed();
    if (!bed) return;
    const mix = BED[stratumAt(Math.max(0, depth)).name] ?? BED['Topsoil Meadows'];
    const now = audio.currentTime;
    bed.windGain.gain.setTargetAtTime(mix.wind, now, 1.1);
    bed.droneGain.gain.setTargetAtTime(mix.drone, now, 1.1);
    bed.rumbleGain.gain.setTargetAtTime(mix.rumble, now, 1.1);
    dripChance = mix.drip;
  }

  /** A single cave drip, dropped into the ambient bed at a random pitch. */
  function drip() {
    if (!ctx || !bed || ctx.state !== 'running' || Math.random() > dripChance * 0.5) return;
    const base = 780 + Math.random() * 620;
    tone({ freq: base, to: base * 0.42, dur: 0.16, gain: 0.022 });
    if (Math.random() < 0.4) tone({ freq: base * 1.5, to: base * 0.6, dur: 0.1, gain: 0.01, delay: 0.07 });
  }
  if (typeof window !== 'undefined') window.setInterval(drip, 1400);

  return {
    unlock: () => {
      ensure();
      setAmbient(0);
    },
    setAmbient,
    dig(soft = false) {
      noise({ dur: 0.14, gain: soft ? 0.05 : 0.11, cutoff: soft ? 520 : 780 });
      tone({ freq: 180, to: 90, dur: 0.12, type: 'triangle', gain: 0.05 });
    },
    place() {
      noise({ dur: 0.09, gain: 0.07, cutoff: 1200 });
      tone({ freq: 320, to: 220, dur: 0.1, type: 'square', gain: 0.03 });
    },
    torch() {
      // Cloth and pitch catch, then the flame settles into a hiss.
      tone({ freq: 420, to: 260, dur: 0.09, type: 'triangle', gain: 0.04 });
      noise({ dur: 0.42, gain: 0.1, cutoff: 2400, highpass: 700 });
      noise({ dur: 0.5, gain: 0.04, cutoff: 900, delay: 0.12 });
    },
    gem(kind) {
      // A chime per tier: the deeper the gem, the higher and fuller its chord.
      const chords = {
        amber: [392, 588],
        sapphire: [494, 741, 988],
        emerald: [587, 880, 1175],
        opal: [659, 988, 1319, 1976],
      };
      (chords[kind] ?? chords.amber).forEach((freq, i) => {
        tone({ freq, dur: 0.55 - i * 0.06, gain: 0.075 - i * 0.012, delay: i * 0.055 });
        tone({ freq: freq * 2, dur: 0.3, gain: 0.02, delay: 0.04 + i * 0.05 });
      });
      if (kind === 'opal') noise({ dur: 0.5, gain: 0.03, cutoff: 5200, highpass: 2500 });
    },
    hurt() {
      tone({ freq: 120, to: 60, dur: 0.22, type: 'sawtooth', gain: 0.08 });
      noise({ dur: 0.18, gain: 0.08, cutoff: 400 });
    },
    fall() {
      noise({ dur: 0.35, gain: 0.16, cutoff: 320 });
    },
    collapse() {
      noise({ dur: 0.9, gain: 0.16, cutoff: 260 });
      tone({ freq: 70, to: 40, dur: 0.8, type: 'triangle', gain: 0.09 });
    },
    warn() {
      // The tremor before a cave-in: the rock groans, the belt alarm pulses.
      noise({ dur: 0.8, gain: 0.09, cutoff: 210 });
      tone({ freq: 58, to: 44, dur: 0.7, type: 'sine', gain: 0.06 });
      [0, 0.32, 0.64].forEach((delay) => tone({ freq: 880, to: 620, dur: 0.12, type: 'square', gain: 0.025, delay }));
    },
    impact() {
      noise({ dur: 0.16, gain: 0.085, cutoff: 460 });
      tone({ freq: 110, to: 62, dur: 0.14, type: 'triangle', gain: 0.045 });
    },
    lavaWarn() {
      // Heat spike: a rising hiss over a swelling low pulse.
      noise({ dur: 1.1, gain: 0.1, cutoff: 3200, highpass: 400 });
      tone({ freq: 62, to: 92, dur: 1.2, type: 'sawtooth', gain: 0.045 });
      [0, 0.4, 0.8].forEach((delay) => tone({ freq: 300, to: 420, dur: 0.2, type: 'triangle', gain: 0.025, delay }));
    },
    rumble() {
      noise({ dur: 0.7, gain: 0.07, cutoff: 170 });
      tone({ freq: 46, to: 34, dur: 0.65, type: 'sine', gain: 0.06 });
    },
    win() {
      [392, 494, 587, 784].forEach((freq, i) => tone({ freq, dur: 0.9, gain: 0.07, delay: i * 0.13 }));
      tone({ freq: 1568, dur: 1.3, gain: 0.03, delay: 0.55 });
    },
    lose() {
      [220, 175, 130].forEach((freq, i) => tone({ freq, dur: 0.7, type: 'triangle', gain: 0.08, delay: i * 0.16 }));
      noise({ dur: 0.7, gain: 0.05, cutoff: 180, delay: 0.42 });
    },
    ui() {
      tone({ freq: 660, to: 520, dur: 0.055, type: 'triangle', gain: 0.03 });
    },
  };
}
