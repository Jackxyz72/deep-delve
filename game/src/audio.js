// Sound: every effect is synthesised on the spot, so the game ships no audio
// files at all. The context is opened on the first click, as browsers require.

export function createAudio() {
  let ctx = null;

  function ensure() {
    if (!ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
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
    osc.connect(amp).connect(audio.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  function noise({ dur = 0.2, gain = 0.12, cutoff = 900, delay = 0 }) {
    const audio = ensure();
    if (!audio) return;
    const start = audio.currentTime + delay;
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
    src.connect(filter).connect(amp).connect(audio.destination);
    src.start(start);
  }

  return {
    unlock: () => {
      ensure();
    },
    dig(soft = false) {
      noise({ dur: 0.14, gain: soft ? 0.05 : 0.11, cutoff: soft ? 520 : 780 });
      tone({ freq: 180, to: 90, dur: 0.12, type: 'triangle', gain: 0.05 });
    },
    place() {
      noise({ dur: 0.09, gain: 0.07, cutoff: 1200 });
      tone({ freq: 320, to: 220, dur: 0.1, type: 'square', gain: 0.03 });
    },
    gem(kind) {
      const base = kind === 'opal' ? 620 : kind === 'emerald' ? 540 : kind === 'sapphire' ? 460 : 400;
      tone({ freq: base, dur: 0.24, type: 'sine', gain: 0.09 });
      tone({ freq: base * 1.5, dur: 0.34, type: 'sine', gain: 0.05, delay: 0.05 });
      tone({ freq: base * 2, dur: 0.4, type: 'sine', gain: 0.03, delay: 0.1 });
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
    rumble() {
      noise({ dur: 0.7, gain: 0.07, cutoff: 170 });
      tone({ freq: 46, to: 34, dur: 0.65, type: 'sine', gain: 0.06 });
    },
    win() {
      [392, 494, 587, 784].forEach((freq, i) => tone({ freq, dur: 0.9, type: 'sine', gain: 0.07, delay: i * 0.13 }));
    },
    lose() {
      [220, 175, 130].forEach((freq, i) => tone({ freq, dur: 0.7, type: 'triangle', gain: 0.08, delay: i * 0.16 }));
    },
    claim() {
      [523, 659, 784, 1046].forEach((freq, i) => tone({ freq, dur: 1.1, type: 'sine', gain: 0.08, delay: i * 0.16 }));
    },
  };
}
