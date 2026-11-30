// Sound: every effect is synthesised on the spot, so the game ships no audio
// files at all. The context opens on the first click; a bed of wind, drone,
// drips and rumble follows the stratum, and an adaptive backsong rides above
// it, changing voice at every stratum boundary. Every call is a no-op when the
// browser has no audio, or the context is still locked.

import { stratumAt } from './config.js';

/** Master level: loud enough for phone earbuds, with the compressor catching peaks. */
const MASTER_GAIN = 1.35;

// Per-stratum ambient mix: wind, drone, rumble, drip chance.
const BED = {
  'Topsoil Meadows': { wind: 0.07, drone: 0.016, rumble: 0, drip: 0 },
  'Sunstone Clay': { wind: 0.04, drone: 0.04, rumble: 0.007, drip: 0.3 },
  'The Darkdeep': { wind: 0.006, drone: 0.07, rumble: 0.016, drip: 0.85 },
  'Crystal Hollows': { wind: 0, drone: 0.062, rumble: 0.02, drip: 1 },
  'The Magma Heart': { wind: 0, drone: 0.052, rumble: 0.095, drip: 0.25 },
};

/**
 * The backsong, one voice per stratum. Each pattern is eight steps long; a
 * chord lasts `chordEvery` steps, a melody slot of null rests, and `pulse` is
 * the level of the rhythmic tick that gives the deeper strata their pulse.
 * The dread rises by design: lighter and slower up top, sparse and low in the
 * Darkdeep, cold and ticking in the Hollows, urgent in the Heart.
 */
const SONGS = {
  'Topsoil Meadows': {
    step: 0.5,
    root: 130.81,
    chords: [[0, 7, 12], [5, 12, 17], [-3, 4, 9], [2, 9, 14]],
    chordEvery: 8,
    melody: [12, null, 15, null, 19, null, 15, 12],
    leadType: 'sine',
    pad: 0.055,
    leadGain: 0.075,
    bass: 0.075,
    pulse: 0,
    pulsePitch: 220,
  },
  'Sunstone Clay': {
    step: 0.43,
    root: 174.61,
    chords: [[0, 7, 12], [-2, 5, 10], [-5, 2, 7], [0, 7, 12]],
    chordEvery: 8,
    melody: [12, 14, 17, null, 19, 17, 14, 12],
    leadType: 'triangle',
    pad: 0.05,
    leadGain: 0.08,
    bass: 0.08,
    pulse: 0,
    pulsePitch: 260,
  },
  'The Darkdeep': {
    step: 0.88,
    root: 98.0,
    chords: [[0, 7, 12], [-1, 6, 11], [-5, 2, 7], [0, 7, 13]],
    chordEvery: 8,
    melody: [null, null, 0, null, null, null, -1, null],
    leadType: 'sine',
    pad: 0.085,
    leadGain: 0.07,
    bass: 0.085,
    pulse: 0,
    pulsePitch: 160,
  },
  'Crystal Hollows': {
    step: 0.36,
    root: 164.81,
    chords: [[0, 7, 14], [-2, 5, 12], [3, 10, 15], [-4, 3, 10]],
    chordEvery: 8,
    melody: [19, null, 24, null, 26, null, 22, null],
    leadType: 'sine',
    pad: 0.045,
    leadGain: 0.075,
    bass: 0.06,
    pulse: 0.55,
    pulsePitch: 988,
  },
  'The Magma Heart': {
    step: 0.24,
    root: 73.42,
    chords: [[0, 6, 12], [0, 6, 13], [-1, 5, 11], [0, 6, 12]],
    chordEvery: 4,
    melody: [12, 11, 12, 18, 12, 11, 6, 12],
    leadType: 'sawtooth',
    pad: 0.06,
    leadGain: 0.08,
    bass: 0.095,
    pulse: 0.7,
    pulsePitch: 146,
  },
};

const songFor = (depth) => SONGS[stratumAt(Math.max(0, depth)).name] ?? SONGS['Topsoil Meadows'];
const hz = (root, semis) => root * 2 ** (semis / 12);

export function createAudio() {
  let ctx = null;
  let master = null;
  let bed = null;
  let dripChance = 0;

  // Backsong state: two buses so a stratum change crossfades instead of cutting.
  let musicStarted = false;
  let musicSong = SONGS['Topsoil Meadows'];
  let musicSongName = 'Topsoil Meadows';
  let musicBuses = null;
  let musicActive = 0;
  let musicStep = 0;
  let musicNextAt = 0;
  let musicTimer = null;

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
      master.gain.value = MASTER_GAIN;
      // A soft limiter after the gain, so a sudden cave-in or a full chord never
      // clips on a phone speaker or headset.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.knee.value = 10;
      limiter.ratio.value = 4;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.25;
      master.connect(limiter).connect(ctx.destination);
      return ctx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function tone({ freq, to, dur = 0.18, type = 'sine', gain = 0.15, delay = 0, bus = null }) {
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
    osc.connect(amp).connect(bus ?? master);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  function noise({ dur = 0.2, gain = 0.15, cutoff = 900, delay = 0, highpass = 0, bus = null }) {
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
      src.connect(hp).connect(filter).connect(amp).connect(bus ?? master);
    } else {
      src.connect(filter).connect(amp).connect(bus ?? master);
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

  // --- the backsong ---------------------------------------------------------

  function musicBus() {
    if (!musicBuses) {
      const audio = ensure();
      if (!audio) return null;
      musicBuses = [audio.createGain(), audio.createGain()];
      for (const bus of musicBuses) {
        bus.gain.value = 0;
        bus.connect(master);
      }
      musicBuses[0].gain.value = 1;
    }
    return musicBuses[musicActive];
  }

  /** One slow pad chord: detuned voices under a soft lowpass, plus a bell. */
  function playPad(bus, freqs, at, length, level) {
    const audio = ctx;
    for (const freq of freqs) {
      for (const detune of [-6, 6]) {
        const osc = audio.createOscillator();
        const filter = audio.createBiquadFilter();
        const g = audio.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        filter.type = 'lowpass';
        filter.frequency.value = 900;
        filter.Q.value = 0.6;
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(level, at + length * 0.38);
        g.gain.linearRampToValueAtTime(level * 0.72, at + length * 0.72);
        g.gain.linearRampToValueAtTime(0.0001, at + length);
        osc.connect(filter).connect(g).connect(bus);
        osc.start(at);
        osc.stop(at + length + 0.05);
      }
    }
  }

  /** A short struck note for the melody: plucked attack, quick decay. */
  function playLead(bus, freq, at, length, gain, type) {
    const audio = ctx;
    const osc = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const g = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    filter.type = 'lowpass';
    filter.frequency.value = type === 'sawtooth' ? 1400 : 2400;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(filter).connect(g).connect(bus);
    osc.start(at);
    osc.stop(at + length + 0.03);
  }

  /** The low root of the chord, held under the pad. */
  function playBass(bus, freq, at, length, gain) {
    const audio = ctx;
    const osc = audio.createOscillator();
    const filter = audio.createBiquadFilter();
    const g = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.06);
    g.gain.linearRampToValueAtTime(0.0001, at + length);
    osc.connect(filter).connect(g).connect(bus);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }

  /** The heartbeat of a stratum: a soft low thump, or a cold high tick. */
  function playPulse(bus, freq, at, gain, high) {
    const audio = ctx;
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = high ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, at);
    if (!high) osc.frequency.exponentialRampToValueAtTime(freq * 0.55, at + 0.16);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + (high ? 0.18 : 0.24));
    osc.connect(g).connect(bus);
    osc.start(at);
    osc.stop(at + 0.3);
  }

  /** Schedule one step of the current stratum's pattern into the active bus. */
  function scheduleStep(at) {
    const song = musicSong;
    const bus = musicBus();
    if (!bus) return;
    const slot = musicStep % 8;
    if (slot === 0) {
      const chord = song.chords[(musicStep / song.chordEvery) % song.chords.length | 0];
      playPad(bus, chord.map((semis) => hz(song.root, semis)), at, song.step * song.chordEvery * 1.15, song.pad);
      playBass(bus, hz(song.root, -12), at, song.step * song.chordEvery * 0.9, song.bass);
    }
    const note = song.melody[slot];
    if (note !== null) {
      playLead(bus, hz(song.root, note), at, song.step * 1.7, song.leadGain, song.leadType);
    }
    if (song.pulse > 0 && slot % (musicSongName === 'The Magma Heart' ? 1 : 2) === 0) {
      playPulse(bus, song.pulsePitch, at, song.pulse * 0.06, song.pulsePitch > 600);
    }
  }

  /** Look a little ahead of the clock and fill the buffer, then repeat. */
  function pumpMusic() {
    const audio = ctx;
    if (!audio || !musicStarted) return;
    while (musicNextAt < audio.currentTime + 1.1) {
      scheduleStep(musicNextAt);
      musicNextAt += musicSong.step;
      musicStep += 1;
    }
  }

  /** Start the backsong from a user gesture; safe to call more than once. */
  function startMusic(depth = 0) {
    const audio = ensure();
    if (!audio) return;
    const go = () => {
      if (!musicStarted) {
        musicStarted = true;
        musicSong = songFor(depth);
        musicSongName = stratumAt(Math.max(0, depth)).name;
        musicBuses = null;
        musicBus();
        musicStep = 0;
        musicNextAt = audio.currentTime + 0.15;
        musicTimer = window.setInterval(pumpMusic, 180);
      } else {
        setMusicDepth(depth);
      }
      pumpMusic();
    };
    if (audio.state === 'suspended') audio.resume().then(go).catch(() => {});
    else go();
  }

  /**
   * Crossfade the backsong to the stratum the player has entered. The outgoing
   * pattern fades over ~2.5 s while the new one fades in, so a boundary is a
   * change of voice, never a cut.
   */
  function setMusicDepth(depth = 0) {
    const band = stratumAt(Math.max(0, depth));
    if (!musicStarted || band.name === musicSongName) return;
    const audio = ctx;
    if (!audio) return;
    const from = musicBuses[musicActive];
    musicActive = 1 - musicActive;
    const to = musicBuses[musicActive];
    const now = audio.currentTime;
    from.gain.cancelScheduledValues(now);
    from.gain.setValueAtTime(from.gain.value, now);
    from.gain.linearRampToValueAtTime(0.0001, now + 2.5);
    to.gain.cancelScheduledValues(now);
    to.gain.setValueAtTime(0.0001, now);
    to.gain.linearRampToValueAtTime(1, now + 2.5);
    musicSong = songFor(depth);
    musicSongName = band.name;
    musicStep = 0;
    musicNextAt = Math.max(musicNextAt, now + 0.08);
  }

  /** A single cave drip, dropped into the ambient bed at a random pitch. */
  function drip() {
    if (!ctx || !bed || ctx.state !== 'running' || Math.random() > dripChance * 0.5) return;
    const base = 780 + Math.random() * 620;
    tone({ freq: base, to: base * 0.42, dur: 0.16, gain: 0.03 });
    if (Math.random() < 0.4) tone({ freq: base * 1.5, to: base * 0.6, dur: 0.1, gain: 0.014, delay: 0.07 });
  }
  if (typeof window !== 'undefined') window.setInterval(drip, 1400);

  return {
    unlock: (depth = 0) => {
      ensure();
      setAmbient(depth);
    },
    startMusic,
    setMusicDepth,
    setAmbient,
    dig(soft = false) {
      // Rock and earth giving way: a heavy low thud, a rough crunch, then a
      // few grains settling. No ringing tone, so it never reads as metal.
      const level = soft ? 0.65 : 1;
      tone({ freq: 92, to: 44, dur: 0.19, type: 'sine', gain: 0.3 * level });
      tone({ freq: 58, to: 38, dur: 0.13, type: 'triangle', gain: 0.14 * level, delay: 0.01 });
      noise({ dur: 0.2, gain: 0.32 * level, cutoff: 360 });
      noise({ dur: 0.075, gain: 0.16 * level, cutoff: 1100, highpass: 240, delay: 0.015 });
      noise({ dur: 0.05, gain: 0.08 * level, cutoff: 700, highpass: 180, delay: 0.12 });
    },
    place() {
      noise({ dur: 0.09, gain: 0.09, cutoff: 1200 });
      tone({ freq: 300, to: 210, dur: 0.1, type: 'sine', gain: 0.045 });
    },
    torch() {
      // Cloth and pitch catch, then the flame settles into a hiss.
      tone({ freq: 420, to: 260, dur: 0.09, type: 'triangle', gain: 0.05 });
      noise({ dur: 0.42, gain: 0.13, cutoff: 2400, highpass: 700 });
      noise({ dur: 0.5, gain: 0.05, cutoff: 900, delay: 0.12 });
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
        tone({ freq, dur: 0.55 - i * 0.06, gain: 0.095 - i * 0.015, delay: i * 0.055 });
        tone({ freq: freq * 2, dur: 0.3, gain: 0.026, delay: 0.04 + i * 0.05 });
      });
      if (kind === 'opal') noise({ dur: 0.5, gain: 0.04, cutoff: 5200, highpass: 2500 });
    },
    hurt() {
      tone({ freq: 120, to: 60, dur: 0.22, type: 'sawtooth', gain: 0.1 });
      noise({ dur: 0.18, gain: 0.1, cutoff: 400 });
    },
    fall() {
      noise({ dur: 0.35, gain: 0.2, cutoff: 320 });
    },
    collapse() {
      noise({ dur: 0.9, gain: 0.2, cutoff: 260 });
      tone({ freq: 70, to: 40, dur: 0.8, type: 'triangle', gain: 0.11 });
    },
    warn() {
      // The tremor before a cave-in: the rock groans, the belt alarm pulses.
      noise({ dur: 0.8, gain: 0.11, cutoff: 210 });
      tone({ freq: 58, to: 44, dur: 0.7, type: 'sine', gain: 0.075 });
      [0, 0.32, 0.64].forEach((delay) => tone({ freq: 880, to: 620, dur: 0.12, type: 'square', gain: 0.032, delay }));
    },
    impact() {
      noise({ dur: 0.16, gain: 0.1, cutoff: 460 });
      tone({ freq: 110, to: 62, dur: 0.14, type: 'triangle', gain: 0.055 });
    },
    lavaWarn() {
      // Heat spike: a rising hiss over a swelling low pulse.
      noise({ dur: 1.1, gain: 0.12, cutoff: 3200, highpass: 400 });
      tone({ freq: 62, to: 92, dur: 1.2, type: 'sawtooth', gain: 0.055 });
      [0, 0.4, 0.8].forEach((delay) => tone({ freq: 300, to: 420, dur: 0.2, type: 'triangle', gain: 0.03, delay }));
    },
    rumble() {
      noise({ dur: 0.7, gain: 0.085, cutoff: 170 });
      tone({ freq: 46, to: 34, dur: 0.65, type: 'sine', gain: 0.07 });
    },
    win() {
      [392, 494, 587, 784].forEach((freq, i) => tone({ freq, dur: 0.9, gain: 0.085, delay: i * 0.13 }));
      tone({ freq: 1568, dur: 1.3, gain: 0.038, delay: 0.55 });
    },
    lose() {
      [220, 175, 130].forEach((freq, i) => tone({ freq, dur: 0.7, type: 'triangle', gain: 0.095, delay: i * 0.16 }));
      noise({ dur: 0.7, gain: 0.06, cutoff: 180, delay: 0.42 });
    },
    ui() {
      tone({ freq: 660, to: 520, dur: 0.055, type: 'triangle', gain: 0.038 });
    },
  };
}
