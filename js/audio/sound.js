// All sound is synthesised with the Web Audio API: no audio files to load.
// Effects are short oscillator/noise envelopes; the music is a slow generative
// arpeggio over a pad, scheduled slightly ahead of time so it never stutters.

const NOTE = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI note → Hz

export class Sound {
  constructor() {
    this.ctx = null;
    this.volume = { master: 0.8, sfx: 0.8, music: 0.5 };
    this.musicOn = true;
    this.last = new Map(); // throttle per sound
    this.musicTimer = null;
    this.intensity = 0; // 0 calm, 1 boss
  }

  /** Browsers only allow audio after a user gesture, so this is called on the first click. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus = this.ctx.createGain();
    this.musicBus.connect(this.master);
    // A little echo for the music
    this.delay = this.ctx.createDelay(1);
    this.delay.delayTime.value = 0.375;
    const fb = this.ctx.createGain();
    fb.gain.value = 0.35;
    this.delay.connect(fb).connect(this.delay);
    this.delay.connect(this.musicBus);
    this.noise = this.#noiseBuffer();
    this.applyVolume();
    if (this.musicOn) this.startMusic();
  }

  setVolume({ master, sfx, music, musicOn }) {
    if (master !== undefined) this.volume.master = master;
    if (sfx !== undefined) this.volume.sfx = sfx;
    if (music !== undefined) this.volume.music = music;
    if (musicOn !== undefined) {
      this.musicOn = musicOn;
      if (this.ctx) musicOn ? this.startMusic() : this.stopMusic();
    }
    this.applyVolume();
  }

  applyVolume() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.volume.master, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.volume.sfx * 0.6, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.volume.music * 0.35, t, 0.2);
  }

  #noiseBuffer() {
    const len = this.ctx.sampleRate * 0.6;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  #tone({ freq, to, type = 'sine', dur = 0.15, gain = 0.3, attack = 0.005, when = 0, bus = this.sfxBus, filter }) {
    const c = this.ctx;
    const t = c.currentTime + when;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc.connect(g);
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filter;
      node = g.connect(f);
      f.connect(bus);
    } else {
      g.connect(bus);
    }
    osc.start(t);
    osc.stop(t + dur + 0.05);
    return node;
  }

  #noise({ dur = 0.3, gain = 0.3, filter = 1200, to = 200, when = 0, bus = this.sfxBus, pass = 'lowpass' }) {
    const c = this.ctx;
    const t = c.currentTime + when;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = pass;
    f.frequency.setValueAtTime(filter, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t);
    src.stop(t + dur);
  }

  /** Play a named effect. Rapid repeats are thinned out so 3x speed doesn't turn into noise. */
  play(name) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = performance.now();
    const gap = { pulse: 55, hit: 40, kill: 45, arc: 70, beam: 90, mortar: 90, boom: 90, spawn: 120 }[name] ?? 30;
    if (now - (this.last.get(name) || 0) < gap) return;
    this.last.set(name, now);

    switch (name) {
      case 'click':
        this.#tone({ freq: 900, type: 'triangle', dur: 0.05, gain: 0.12 });
        break;
      case 'build':
        this.#tone({ freq: 220, to: 440, type: 'triangle', dur: 0.12, gain: 0.25 });
        this.#tone({ freq: 660, type: 'sine', dur: 0.15, gain: 0.12, when: 0.06 });
        break;
      case 'wall':
        this.#tone({ freq: 160, to: 110, type: 'square', dur: 0.08, gain: 0.12, filter: 900 });
        break;
      case 'upgrade':
        [523, 659, 784, 1047].forEach((f, k) => this.#tone({ freq: f, type: 'triangle', dur: 0.12, gain: 0.16, when: k * 0.05 }));
        break;
      case 'sell':
        this.#tone({ freq: 880, to: 330, type: 'triangle', dur: 0.18, gain: 0.18 });
        break;
      case 'denied':
        this.#tone({ freq: 140, type: 'square', dur: 0.12, gain: 0.12, filter: 700 });
        this.#tone({ freq: 110, type: 'square', dur: 0.14, gain: 0.12, filter: 700, when: 0.08 });
        break;
      case 'pulse':
        this.#tone({ freq: 1100, to: 500, type: 'square', dur: 0.06, gain: 0.05, filter: 3000 });
        break;
      case 'arc':
        this.#noise({ dur: 0.12, gain: 0.14, filter: 6000, to: 2000 });
        this.#tone({ freq: 1800, to: 600, type: 'sawtooth', dur: 0.1, gain: 0.05, filter: 4000 });
        break;
      case 'beam':
        this.#tone({ freq: 2200, to: 300, type: 'sawtooth', dur: 0.25, gain: 0.09, filter: 5000 });
        break;
      case 'mortar':
        this.#tone({ freq: 200, to: 80, type: 'sine', dur: 0.12, gain: 0.22 });
        break;
      case 'boom':
        this.#noise({ dur: 0.35, gain: 0.3, filter: 900, to: 60 });
        this.#tone({ freq: 90, to: 40, type: 'sine', dur: 0.3, gain: 0.3 });
        break;
      case 'kill':
        this.#tone({ freq: 600 + Math.random() * 200, to: 120, type: 'triangle', dur: 0.12, gain: 0.08 });
        break;
      case 'bigkill':
        this.#noise({ dur: 0.9, gain: 0.4, filter: 1500, to: 50 });
        this.#tone({ freq: 120, to: 30, type: 'sawtooth', dur: 0.8, gain: 0.25, filter: 800 });
        break;
      case 'leak':
        this.#tone({ freq: 220, to: 70, type: 'sawtooth', dur: 0.4, gain: 0.25, filter: 1200 });
        this.#noise({ dur: 0.25, gain: 0.2, filter: 600, to: 80 });
        break;
      case 'wave':
        [392, 523].forEach((f, k) => this.#tone({ freq: f, type: 'triangle', dur: 0.25, gain: 0.18, when: k * 0.12 }));
        break;
      case 'boss':
        [110, 104, 98].forEach((f, k) => this.#tone({ freq: f, type: 'sawtooth', dur: 0.45, gain: 0.22, when: k * 0.35, filter: 900 }));
        break;
      case 'cleared':
        [659, 784].forEach((f, k) => this.#tone({ freq: f, type: 'sine', dur: 0.2, gain: 0.12, when: k * 0.08 }));
        break;
      case 'coin':
        this.#tone({ freq: 1320, type: 'square', dur: 0.06, gain: 0.06, filter: 5000 });
        this.#tone({ freq: 1760, type: 'square', dur: 0.1, gain: 0.06, filter: 5000, when: 0.05 });
        break;
      case 'won':
        [523, 659, 784, 1047, 784, 1047].forEach((f, k) => this.#tone({ freq: f, type: 'triangle', dur: 0.3, gain: 0.2, when: k * 0.12 }));
        break;
      case 'lost':
        [392, 330, 262, 196].forEach((f, k) => this.#tone({ freq: f, type: 'sawtooth', dur: 0.45, gain: 0.16, when: k * 0.22, filter: 1200 }));
        break;
      default:
    }
  }

  /** Turn game events into sounds. */
  handle(events) {
    for (const ev of events) {
      if (ev.type === 'shoot') this.play(ev.tower === 'mortar' ? 'mortar' : 'pulse');
      else if (ev.type === 'chain') this.play('arc');
      else if (ev.type === 'beam') this.play('beam');
      else if (ev.type === 'explosion') this.play('boom');
      else if (ev.type === 'kill') this.play(ev.boss ? 'bigkill' : 'kill');
      else if (ev.type === 'build') this.play(ev.tower === 'wall' ? 'wall' : 'build');
      else if (['upgrade', 'sell', 'denied', 'leak', 'won', 'lost', 'cleared'].includes(ev.type)) this.play(ev.type);
      else if (ev.type === 'wave') {
        this.play(ev.boss ? 'boss' : 'wave');
        // The music fills out as the waves go on, and peaks for bosses.
        this.intensity = ev.boss ? 1 : Math.min(0.8, (ev.n - 1) / 24);
      } else if (ev.type === 'early') this.play('coin');
      if (ev.type === 'won' || ev.type === 'lost') this.intensity = 0;
    }
  }

  // ---- music ---------------------------------------------------------------------------------

  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    const scale = [0, 3, 5, 7, 10, 12, 15]; // minor pentatonic-ish
    const chords = [45, 41, 48, 43]; // A, F, C, G roots
    const beat = 60 / 96 / 2; // eighth notes at 96 bpm
    let step = 0;
    let next = this.ctx.currentTime + 0.1;
    const schedule = () => {
      while (next < this.ctx.currentTime + 0.25) {
        const bar = Math.floor(step / 16) % chords.length;
        const root = chords[bar];
        const when = next - this.ctx.currentTime;
        if (step % 16 === 0) {
          // Pad chord: root, fifth, octave, softly
          for (const n of [root, root + 7, root + 12, root + 15]) {
            this.#tone({ freq: NOTE(n), type: 'sawtooth', dur: beat * 16, gain: 0.05, attack: 0.6, when, bus: this.musicBus, filter: 700 });
          }
        }
        if (step % 2 === 0 || this.intensity >= 0.35) {
          const n = root + 24 + scale[(step * 3 + bar * 2) % scale.length];
          const g = step % 4 === 0 ? 0.09 : 0.05;
          const node = this.#tone({ freq: NOTE(n), type: 'triangle', dur: beat * 1.6, gain: g, when, bus: this.musicBus, filter: 2400 });
          if (node && step % 4 === 0) node.connect(this.delay);
        }
        if (step % 4 === 0) this.#tone({ freq: NOTE(root - 12), type: 'sine', dur: beat * 3, gain: 0.12 + this.intensity * 0.05, when, bus: this.musicBus });
        // Later waves add a soft off-beat hi-hat.
        if (this.intensity >= 0.55 && step % 2 === 1)
          this.#noise({ dur: 0.05, gain: 0.04 + this.intensity * 0.03, filter: 7000, to: 8000, when, bus: this.musicBus, pass: 'highpass' });
        next += beat;
        step++;
      }
    };
    schedule();
    this.musicTimer = setInterval(schedule, 100);
  }

  stopMusic() {
    clearInterval(this.musicTimer);
    this.musicTimer = null;
  }
}
