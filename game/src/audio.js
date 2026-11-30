// The delve's sound engine. Nothing is loaded from disk: every rumble, chime
// and note is built out of oscillators and noise buffers at the moment it is
// needed. The context is only created once the player has interacted with the
// page; from then on an ambience bed and a stratum-aware backsong run together.
// All entry points are silent no-ops when Web Audio is missing or still locked.

import { stratumAt } from './config.js';

/** Master fader level; the limiter downstream catches the peaks. */
const HOT = 1.35;

/** How long one stratum's music takes to hand over to the next, in seconds. */
const HANDOVER = 2.5;

// The ambience bed per stratum: airy wind, a low drone and deep rumble levels,
// plus how often a cave drip may fall.
const BED_MIX = {
  'Topsoil Meadows': { air: 0.07, drone: 0.016, deep: 0, drip: 0 },
  'Sunstone Clay': { air: 0.04, drone: 0.04, deep: 0.007, drip: 0.3 },
  'The Darkdeep': { air: 0.006, drone: 0.07, deep: 0.016, drip: 0.85 },
  'Crystal Hollows': { air: 0, drone: 0.062, deep: 0.02, drip: 1 },
  'The Magma Heart': { air: 0, drone: 0.052, deep: 0.095, drip: 0.25 },
};

// One pattern per stratum. Eight steps to the bar; a fresh chord lands every
// `bar` steps, `notes` holds one optional melody degree per step, and `tick`
// is the level of the rhythmic pulse (none up top, a cold ping in the Hollows,
// a driving thump in the Heart).
const SCORE = {
  'Topsoil Meadows': {
    beat: 0.5,
    root: 130.81,
    bar: 8,
    chords: [[0, 7, 12], [5, 12, 17], [-3, 4, 9], [2, 9, 14]],
    notes: [12, null, 15, null, 19, null, 15, 12],
    lead: 'sine',
    padLevel: 0.055,
    leadLevel: 0.075,
    bassLevel: 0.075,
    tick: 0,
    tickHz: 220,
  },
  'Sunstone Clay': {
    beat: 0.43,
    root: 174.61,
    bar: 8,
    chords: [[0, 7, 12], [-2, 5, 10], [-5, 2, 7], [0, 7, 12]],
    notes: [12, 14, 17, null, 19, 17, 14, 12],
    lead: 'triangle',
    padLevel: 0.05,
    leadLevel: 0.08,
    bassLevel: 0.08,
    tick: 0,
    tickHz: 260,
  },
  'The Darkdeep': {
    beat: 0.88,
    root: 98.0,
    bar: 8,
    chords: [[0, 7, 12], [-1, 6, 11], [-5, 2, 7], [0, 7, 13]],
    notes: [null, null, 0, null, null, null, -1, null],
    lead: 'sine',
    padLevel: 0.085,
    leadLevel: 0.07,
    bassLevel: 0.085,
    tick: 0,
    tickHz: 160,
  },
  'Crystal Hollows': {
    beat: 0.36,
    root: 164.81,
    bar: 8,
    chords: [[0, 7, 14], [-2, 5, 12], [3, 10, 15], [-4, 3, 10]],
    notes: [19, null, 24, null, 26, null, 22, null],
    lead: 'sine',
    padLevel: 0.045,
    leadLevel: 0.075,
    bassLevel: 0.06,
    tick: 0.55,
    tickHz: 988,
  },
  'The Magma Heart': {
    beat: 0.24,
    root: 73.42,
    bar: 4,
    chords: [[0, 6, 12], [0, 6, 13], [-1, 5, 11], [0, 6, 12]],
    notes: [12, 11, 12, 18, 12, 11, 6, 12],
    lead: 'sawtooth',
    padLevel: 0.06,
    leadLevel: 0.08,
    bassLevel: 0.095,
    tick: 0.7,
    tickHz: 146,
  },
};

/** The scale degree `step` semitones above `root`. */
const degree = (root, step) => root * 2 ** (step / 12);

function scoreAt(depth) {
  const name = stratumAt(Math.max(0, depth)).name;
  return { pattern: SCORE[name] ?? SCORE['Topsoil Meadows'], name };
}

export function createAudio() {
  let ctx = null;
  let master = null;
  let bed = null;
  let dripOdds = 0;

  // Backsong playback state. Two decks feed the master so that a stratum
  // change can dissolve one pattern into the next rather than cutting.
  let running = false;
  let pattern = SCORE['Topsoil Meadows'];
  let patternName = 'Topsoil Meadows';
  let decks = null;
  let deckIndex = 0;
  let step = 0;
  let dueAt = 0;
  let ticker = null;

  /** Open (or resume) the context; null when the browser cannot make one. */
  function open() {
    if (ctx) {
      if (ctx.state === 'suspended') {
        const pending = ctx.resume();
        if (pending && pending.catch) pending.catch(() => {});
      }
      return ctx;
    }
    try {
      const Audio = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!Audio) return null;
      ctx = new Audio();
      master = ctx.createGain();
      master.gain.value = HOT;
      // A gentle limiter after the fader: full chords and sudden collapses stay
      // inside the rails instead of clipping a phone speaker.
      const rail = ctx.createDynamicsCompressor();
      rail.threshold.value = -8;
      rail.knee.value = 10;
      rail.ratio.value = 4;
      rail.attack.value = 0.003;
      rail.release.value = 0.25;
      master.connect(rail).connect(ctx.destination);
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  /** A single swept oscillator with an envelope. */
  function blip({ freq, to, dur = 0.18, wave = 'sine', level = 0.15, wait = 0, out = null }) {
    const a = open();
    if (!a) return;
    const at = a.currentTime + wait;
    const osc = a.createOscillator();
    const env = a.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, at);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + dur);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(level, at + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(env).connect(out ?? master);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  /** A burst of decaying noise through a lowpass (and optional highpass). */
  function crunch({ dur = 0.2, level = 0.15, cutoff = 900, wait = 0, from = 0, out = null }) {
    const a = open();
    if (!a) return;
    const frames = Math.floor(a.sampleRate * dur);
    const buffer = a.createBuffer(1, frames, a.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      const fade = (1 - i / frames) ** 2;
      data[i] = (Math.random() * 2 - 1) * fade;
    }
    const src = a.createBufferSource();
    src.buffer = buffer;
    const low = a.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = cutoff;
    const env = a.createGain();
    env.gain.value = level;
    if (from > 0) {
      const high = a.createBiquadFilter();
      high.type = 'highpass';
      high.frequency.value = from;
      src.connect(high).connect(low).connect(env).connect(out ?? master);
    } else {
      src.connect(low).connect(env).connect(out ?? master);
    }
    src.start(a.currentTime + wait);
  }

  /** A seam-free looping noise source: `brown` is soft and low, else airy. */
  function loopedNoise(seconds, brown) {
    const a = open();
    if (!a) return null;
    const frames = Math.floor(a.sampleRate * seconds);
    const buffer = a.createBuffer(1, frames, a.sampleRate);
    const data = buffer.getChannelData(0);
    let walk = 0;
    for (let i = 0; i < frames; i += 1) {
      const white = Math.random() * 2 - 1;
      walk = (walk + 0.02 * white) / 1.02;
      data[i] = brown ? Math.max(-1, Math.min(1, walk * 3.2)) : white * 0.5;
    }
    // Fade both ends into silence so the loop point is inaudible.
    const edge = Math.min(512, frames >> 3);
    for (let i = 0; i < edge; i += 1) {
      const taper = i / edge;
      data[i] *= taper;
      data[frames - 1 - i] *= taper;
    }
    const src = a.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  /** Wind, drone and rumble, each behind its own gain we can ride. */
  function makeBed() {
    const a = open();
    if (!a) return null;

    const airFilter = a.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 520;
    airFilter.Q.value = 0.55;
    const airGain = a.createGain();
    airGain.gain.value = 0;
    loopedNoise(3.1, false).connect(airFilter).connect(airGain).connect(master);

    const droneGain = a.createGain();
    droneGain.gain.value = 0;
    const droneFilter = a.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 240;
    droneFilter.connect(droneGain).connect(master);
    // Three detuned-ish partials make the drone breathe instead of humming.
    [[52, 'sine', 0.7], [39, 'triangle', 0.7], [78, 'sine', 0.25]].forEach(([freq, wave, level]) => {
      const osc = a.createOscillator();
      osc.type = wave;
      osc.frequency.value = freq;
      const mix = a.createGain();
      mix.gain.value = level;
      osc.connect(mix).connect(droneFilter);
      osc.start();
    });

    const rumbleFilter = a.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 95;
    const rumbleGain = a.createGain();
    rumbleGain.gain.value = 0;
    loopedNoise(2.7, true).connect(rumbleFilter).connect(rumbleGain).connect(master);

    return { airGain, droneGain, rumbleGain };
  }

  function setAmbient(depth = 0) {
    const a = open();
    if (!a) return;
    if (!bed) bed = makeBed();
    if (!bed) return;
    const mix = BED_MIX[stratumAt(Math.max(0, depth)).name] ?? BED_MIX['Topsoil Meadows'];
    const now = a.currentTime;
    bed.airGain.gain.setTargetAtTime(mix.air, now, 1.1);
    bed.droneGain.gain.setTargetAtTime(mix.drone, now, 1.1);
    bed.rumbleGain.gain.setTargetAtTime(mix.deep, now, 1.1);
    dripOdds = mix.drip;
  }

  // --- backsong -------------------------------------------------------------

  function activeDeck() {
    if (!decks) {
      const a = open();
      if (!a) return null;
      decks = [a.createGain(), a.createGain()];
      decks.forEach((g, i) => {
        g.gain.value = i === 0 ? 1 : 0;
        g.connect(master);
      });
    }
    return decks[deckIndex];
  }

  /** A slow detuned pad chord under a soft lowpass. */
  function chordPad(out, freqs, at, span, level) {
    for (const freq of freqs) {
      for (const cents of [-6, 6]) {
        const osc = ctx.createOscillator();
        const low = ctx.createBiquadFilter();
        const env = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = cents;
        low.type = 'lowpass';
        low.frequency.value = 900;
        low.Q.value = 0.6;
        env.gain.setValueAtTime(0.0001, at);
        env.gain.linearRampToValueAtTime(level, at + span * 0.38);
        env.gain.linearRampToValueAtTime(level * 0.72, at + span * 0.72);
        env.gain.linearRampToValueAtTime(0.0001, at + span);
        osc.connect(low).connect(env).connect(out);
        osc.start(at);
        osc.stop(at + span + 0.05);
      }
    }
  }

  /** A plucked melody note: quick attack, quick decay. */
  function leadNote(out, freq, at, span, level, wave) {
    const osc = ctx.createOscillator();
    const low = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    low.type = 'lowpass';
    low.frequency.value = wave === 'sawtooth' ? 1400 : 2400;
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(level, at + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, at + span);
    osc.connect(low).connect(env).connect(out);
    osc.start(at);
    osc.stop(at + span + 0.03);
  }

  /** The held root beneath the pad. */
  function bassNote(out, freq, at, span, level) {
    const osc = ctx.createOscillator();
    const low = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    low.type = 'lowpass';
    low.frequency.value = 320;
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(level, at + 0.06);
    env.gain.linearRampToValueAtTime(0.0001, at + span);
    osc.connect(low).connect(env).connect(out);
    osc.start(at);
    osc.stop(at + span + 0.05);
  }

  /** The rhythmic tick: a soft thump low down, a cold ping up high. */
  function pulse(out, freq, at, level) {
    const high = freq > 600;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = high ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, at);
    if (!high) osc.frequency.exponentialRampToValueAtTime(freq * 0.55, at + 0.16);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(level, at + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, at + (high ? 0.18 : 0.24));
    osc.connect(env).connect(out);
    osc.start(at);
    osc.stop(at + 0.3);
  }

  /** Write one step of the current pattern into the active deck. */
  function emitStep(at) {
    const out = activeDeck();
    if (!out) return;
    const song = pattern;
    const slot = step % 8;
    if (slot === 0) {
      const pick = ((step / song.bar) | 0) % song.chords.length;
      const chord = song.chords[pick];
      chordPad(out, chord.map((n) => degree(song.root, n)), at, song.beat * song.bar * 1.15, song.padLevel);
      bassNote(out, degree(song.root, -12), at, song.beat * song.bar * 0.9, song.bassLevel);
    }
    const note = song.notes[slot];
    if (note !== null) leadNote(out, degree(song.root, note), at, song.beat * 1.7, song.leadLevel, song.lead);
    const every = patternName === 'The Magma Heart' ? 1 : 2;
    if (song.tick > 0 && slot % every === 0) pulse(out, song.tickHz, at, song.tick * 0.06);
  }

  /** Keep about a second of music scheduled ahead of the clock. */
  function pump() {
    const a = ctx;
    if (!a || !running) return;
    while (dueAt < a.currentTime + 1.1) {
      emitStep(dueAt);
      dueAt += pattern.beat;
      step += 1;
    }
  }

  /** Begin the backsong from a gesture; calling again just updates the depth. */
  function startMusic(depth = 0) {
    const a = open();
    if (!a) return;
    const begin = () => {
      if (running) {
        setMusicDepth(depth);
      } else {
        running = true;
        const here = scoreAt(depth);
        pattern = here.pattern;
        patternName = here.name;
        decks = null;
        activeDeck();
        step = 0;
        dueAt = a.currentTime + 0.15;
        ticker = typeof window !== 'undefined' ? window.setInterval(pump, 180) : null;
      }
      pump();
    };
    if (a.state === 'suspended') a.resume().then(begin).catch(() => {});
    else begin();
  }

  /**
   * Dissolve into the pattern of the stratum the player just entered: the old
   * deck fades out while the new one fades in over ~2.5 s.
   */
  function setMusicDepth(depth = 0) {
    const here = scoreAt(depth);
    if (!running || here.name === patternName) return;
    const a = ctx;
    if (!a || !decks) return;
    const from = decks[deckIndex];
    deckIndex = 1 - deckIndex;
    const to = decks[deckIndex];
    const now = a.currentTime;
    from.gain.cancelScheduledValues(now);
    from.gain.setValueAtTime(from.gain.value, now);
    from.gain.linearRampToValueAtTime(0.0001, now + HANDOVER);
    to.gain.cancelScheduledValues(now);
    to.gain.setValueAtTime(0.0001, now);
    to.gain.linearRampToValueAtTime(1, now + HANDOVER);
    pattern = here.pattern;
    patternName = here.name;
    step = 0;
    dueAt = Math.max(dueAt, now + 0.08);
  }

  /** Occasionally let a cave drip fall into the bed, at a random pitch. */
  function drip() {
    if (!ctx || !bed || ctx.state !== 'running' || Math.random() > dripOdds * 0.5) return;
    const base = 780 + Math.random() * 620;
    blip({ freq: base, to: base * 0.42, dur: 0.16, level: 0.03 });
    if (Math.random() < 0.4) blip({ freq: base * 1.5, to: base * 0.6, dur: 0.1, level: 0.014, wait: 0.07 });
  }
  if (typeof window !== 'undefined') window.setInterval(drip, 1400);

  return {
    /** Called from the first click: open the context and set the bed. */
    unlock(depth = 0) {
      open();
      setAmbient(depth);
    },

    startMusic,
    setMusicDepth,
    setAmbient,

    /** Rock gives way: a heavy low thud and a rough, low-passed crunch. */
    dig(soft = false) {
      const level = soft ? 0.65 : 1;
      blip({ freq: 92, to: 44, dur: 0.19, wave: 'sine', level: 0.3 * level });
      blip({ freq: 58, to: 38, dur: 0.13, wave: 'triangle', level: 0.14 * level, wait: 0.01 });
      crunch({ dur: 0.2, level: 0.32 * level, cutoff: 360 });
      crunch({ dur: 0.075, level: 0.16 * level, cutoff: 1100, from: 240, wait: 0.015 });
      crunch({ dur: 0.05, level: 0.08 * level, cutoff: 700, from: 180, wait: 0.12 });
    },

    /** A block set down: a soft tap of grit. */
    place() {
      crunch({ dur: 0.09, level: 0.09, cutoff: 1200 });
      blip({ freq: 300, to: 210, dur: 0.1, level: 0.045 });
    },

    /** Cloth and pitch catch, then the flame settles to a hiss. */
    torch() {
      blip({ freq: 420, to: 260, dur: 0.09, wave: 'triangle', level: 0.05 });
      crunch({ dur: 0.42, level: 0.13, cutoff: 2400, from: 700 });
      crunch({ dur: 0.5, level: 0.05, cutoff: 900, wait: 0.12 });
    },

    /** A chime per gem tier; deeper gems ring higher and fuller. */
    gem(kind) {
      const chimes = {
        amber: [392, 588],
        sapphire: [494, 741, 988],
        emerald: [587, 880, 1175],
        opal: [659, 988, 1319, 1976],
      };
      (chimes[kind] ?? chimes.amber).forEach((freq, i) => {
        blip({ freq, dur: 0.55 - i * 0.06, level: 0.095 - i * 0.015, wait: i * 0.055 });
        blip({ freq: freq * 2, dur: 0.3, level: 0.026, wait: 0.04 + i * 0.05 });
      });
      if (kind === 'opal') crunch({ dur: 0.5, level: 0.04, cutoff: 5200, from: 2500 });
    },

    hurt() {
      blip({ freq: 120, to: 60, dur: 0.22, wave: 'sawtooth', level: 0.1 });
      crunch({ dur: 0.18, level: 0.1, cutoff: 400 });
    },

    fall() {
      crunch({ dur: 0.35, level: 0.2, cutoff: 320 });
    },

    collapse() {
      crunch({ dur: 0.9, level: 0.2, cutoff: 260 });
      blip({ freq: 70, to: 40, dur: 0.8, wave: 'triangle', level: 0.11 });
    },

    /** The tremor before a cave-in: rock groans, the belt alarm pulses. */
    warn() {
      crunch({ dur: 0.8, level: 0.11, cutoff: 210 });
      blip({ freq: 58, to: 44, dur: 0.7, level: 0.075 });
      [0, 0.32, 0.64].forEach((wait) => blip({ freq: 880, to: 620, dur: 0.12, wave: 'square', level: 0.032, wait }));
    },

    impact() {
      crunch({ dur: 0.16, level: 0.1, cutoff: 460 });
      blip({ freq: 110, to: 62, dur: 0.14, wave: 'triangle', level: 0.055 });
    },

    /** Heat spike: a rising hiss over a swelling low pulse. */
    lavaWarn() {
      crunch({ dur: 1.1, level: 0.12, cutoff: 3200, from: 400 });
      blip({ freq: 62, to: 92, dur: 1.2, wave: 'sawtooth', level: 0.055 });
      [0, 0.4, 0.8].forEach((wait) => blip({ freq: 300, to: 420, dur: 0.2, wave: 'triangle', level: 0.03, wait }));
    },

    rumble() {
      crunch({ dur: 0.7, level: 0.085, cutoff: 170 });
      blip({ freq: 46, to: 34, dur: 0.65, level: 0.07 });
    },

    win() {
      [392, 494, 587, 784].forEach((freq, i) => blip({ freq, dur: 0.9, level: 0.085, wait: i * 0.13 }));
      blip({ freq: 1568, dur: 1.3, level: 0.038, wait: 0.55 });
    },

    lose() {
      [220, 175, 130].forEach((freq, i) => blip({ freq, dur: 0.7, wave: 'triangle', level: 0.095, wait: i * 0.16 }));
      crunch({ dur: 0.7, level: 0.06, cutoff: 180, wait: 0.42 });
    },

    ui() {
      blip({ freq: 660, to: 520, dur: 0.055, wave: 'triangle', level: 0.038 });
    },
  };
}
