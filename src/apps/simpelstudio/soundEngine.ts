import { InstrumentId, midiToFreq, StudioProject } from './musicTheory';

function buildReverbImpulse(ctx: BaseAudioContext, seconds = 2.0, decay = 2.7): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return buf;
}

function buildDriveCurve(amount = 24): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class SoundEngine {
  ctx: BaseAudioContext;
  lastGr700Freq: number | null = null;
  lastGr700Time = -10;

  compressor: DynamicsCompressorNode;
  masterGain: GainNode;
  reverbSend: GainNode;
  convolver: ConvolverNode;
  reverbLP: BiquadFilterNode;

  chorusSend: GainNode;
  chorusDelay: DelayNode;
  chorusLfo: OscillatorNode;
  chorusLfoDepth: GainNode;
  chorusWet: GainNode;

  delaySend: GainNode;
  delayNode: DelayNode;
  delayFilter: BiquadFilterNode;
  delayFeedback: GainNode;
  delayWet: GainNode;

  noiseBuffer: AudioBuffer;
  driveCurve: Float32Array<ArrayBuffer>;

  constructor(ctx: BaseAudioContext, reverbEnabled = true) {
    this.ctx = ctx;

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -10;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.14;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.85;

    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = reverbEnabled ? 0.24 : 0.0;

    this.convolver = ctx.createConvolver();
    this.convolver.buffer = buildReverbImpulse(ctx, 2.0, 2.7);

    this.reverbLP = ctx.createBiquadFilter();
    this.reverbLP.type = 'lowpass';
    this.reverbLP.frequency.value = 3400;

    this.masterGain.connect(this.compressor);
    this.reverbSend.connect(this.convolver);
    this.convolver.connect(this.reverbLP);
    this.reverbLP.connect(this.compressor);

    // 80s Chorus-bus
    this.chorusSend = ctx.createGain();
    this.chorusDelay = ctx.createDelay(0.06);
    this.chorusDelay.delayTime.value = 0.018;
    this.chorusLfo = ctx.createOscillator();
    this.chorusLfo.type = 'sine';
    this.chorusLfo.frequency.value = 1.45;
    this.chorusLfoDepth = ctx.createGain();
    this.chorusLfoDepth.gain.value = 0.0042;
    this.chorusWet = ctx.createGain();
    this.chorusWet.gain.value = 0.45;

    this.chorusLfo.connect(this.chorusLfoDepth);
    this.chorusLfoDepth.connect(this.chorusDelay.delayTime);
    this.chorusSend.connect(this.chorusDelay);
    this.chorusDelay.connect(this.chorusWet);
    this.chorusWet.connect(this.compressor);
    this.chorusLfo.start(0);

    // 80s Slapback Delay-bus
    this.delaySend = ctx.createGain();
    this.delayNode = ctx.createDelay(0.5);
    this.delayNode.delayTime.value = 0.145;
    this.delayFilter = ctx.createBiquadFilter();
    this.delayFilter.type = 'lowpass';
    this.delayFilter.frequency.value = 2600;
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.24;
    this.delayWet = ctx.createGain();
    this.delayWet.gain.value = 0.34;

    this.delaySend.connect(this.delayNode);
    this.delayNode.connect(this.delayFilter);
    this.delayFilter.connect(this.delayWet);
    this.delayFilter.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);
    this.delayWet.connect(this.compressor);

    this.compressor.connect(ctx.destination);

    this.noiseBuffer = this.createNoiseBuffer(1.5);
    this.driveCurve = buildDriveCurve(24);
    this.setReverb(reverbEnabled);
  }

  createNoiseBuffer(sec: number): AudioBuffer {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  setReverb(enabled: boolean) {
    this.reverbSend.gain.setValueAtTime(enabled ? 0.24 : 0.0, this.ctx.currentTime);
  }

  route(node: AudioNode, volume = 0.8, reverbAmt = 0.5, fx: { chorus?: number; delay?: number } | null = null) {
    const g = this.ctx.createGain();
    g.gain.value = volume;
    node.connect(g);
    g.connect(this.masterGain);
    if (reverbAmt > 0) {
      const rv = this.ctx.createGain();
      rv.gain.value = reverbAmt;
      g.connect(rv);
      rv.connect(this.reverbSend);
    }
    if (fx && fx.chorus && fx.chorus > 0) {
      const ch = this.ctx.createGain();
      ch.gain.value = fx.chorus;
      g.connect(ch);
      ch.connect(this.chorusSend);
    }
    if (fx && fx.delay && fx.delay > 0) {
      const dl = this.ctx.createGain();
      dl.gain.value = fx.delay;
      g.connect(dl);
      dl.connect(this.delaySend);
    }
    return g;
  }

  playNote(instrument: InstrumentId, midi: number, time: number, duration = 0.28, volume = 0.8) {
    if (instrument === 'drums') {
      this.playDrum(midi, time, volume);
      return;
    }
    const freq = midiToFreq(midi);
    switch (instrument) {
      case 'gr700':
        this.playGr700(freq, time, duration, volume);
        break;
      case 'parade_stabs':
        this.playParadeStabs(freq, time, duration, volume);
        break;
      case 'funk_bass80s':
        this.playFunkBass80s(freq, time, duration, volume);
        break;
      case 'high_mod80s':
        this.playHighMod80s(freq, time, duration, volume);
        break;
      case 'eguitar':
        this.playElectricGuitar(freq, time, duration, volume);
        break;
      case 'aguitar':
        this.playAcousticGuitar(freq, time, duration, volume);
        break;
      case 'bass':
        this.playBass(freq, time, duration, volume);
        break;
      case 'piano':
        this.playPiano(freq, time, duration, volume);
        break;
      case 'synth':
        this.playSynth(freq, time, duration, volume);
        break;
      case 'pad':
        this.playPad(freq, time, duration, volume);
        break;
      default:
        this.playPiano(freq, time, duration, volume);
    }
  }

  playGr700(freq: number, time: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'square';

    const canGlide = this.lastGr700Freq && time - this.lastGr700Time > 0 && time - this.lastGr700Time < 1.1;
    const startFreq = canGlide && this.lastGr700Freq ? this.lastGr700Freq : freq * 0.93;
    const glideTime = canGlide ? 0.048 : 0.026;

    o1.frequency.setValueAtTime(startFreq, time);
    o1.frequency.exponentialRampToValueAtTime(freq, time + glideTime);
    o2.frequency.setValueAtTime(startFreq * 1.004, time);
    o2.frequency.exponentialRampToValueAtTime(freq * 1.004, time + glideTime);

    this.lastGr700Freq = freq;
    this.lastGr700Time = time;

    const g1 = ctx.createGain();
    g1.gain.value = 0.62;
    const g2 = ctx.createGain();
    g2.gain.value = 0.34;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 12.5;
    lp.frequency.setValueAtTime(520, time);
    lp.frequency.exponentialRampToValueAtTime(3250, time + 0.018);
    lp.frequency.exponentialRampToValueAtTime(420, time + Math.min(0.18, Math.max(0.11, dur * 0.65)));

    const nasal = ctx.createBiquadFilter();
    nasal.type = 'peaking';
    nasal.frequency.value = 1350;
    nasal.Q.value = 2.0;
    nasal.gain.value = 4.5;

    const env = ctx.createGain();
    const relEnd = time + Math.max(0.22, dur + 0.12);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.46, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.24, time + Math.min(0.14, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, relEnd);

    o1.connect(g1);
    o2.connect(g2);
    g1.connect(lp);
    g2.connect(lp);
    lp.connect(nasal);
    nasal.connect(env);

    this.route(env, vol, 0.35, { chorus: 0.65, delay: 0.45 });

    const stopAt = relEnd + 0.03;
    o1.start(time);
    o2.start(time);
    o1.stop(stopAt);
    o2.stop(stopAt);
  }

  playParadeStabs(freq: number, time: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, time);
    o2.frequency.setValueAtTime(freq, time);
    o1.detune.setValueAtTime(-9, time);
    o2.detune.setValueAtTime(9, time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 5.5;
    lp.frequency.setValueAtTime(Math.min(6200, freq * 11), time);
    lp.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.4), time + 0.14);

    const env = ctx.createGain();
    const stabDur = Math.min(0.26, Math.max(0.15, dur * 0.75));
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.44, time + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, time + stabDur);

    o1.connect(lp);
    o2.connect(lp);
    lp.connect(env);
    this.route(env, vol, 0.4, { chorus: 0.55, delay: 0.15 });

    const stopAt = time + stabDur + 0.03;
    o1.start(time);
    o2.start(time);
    o1.stop(stopAt);
    o2.stop(stopAt);
  }

  playFunkBass80s(freq: number, time: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const main = ctx.createOscillator();
    const sub = ctx.createOscillator();
    main.type = 'sawtooth';
    sub.type = 'square';
    main.frequency.setValueAtTime(freq, time);
    sub.frequency.setValueAtTime(freq * 0.5, time);

    const gMain = ctx.createGain();
    gMain.gain.value = 0.62;
    const gSub = ctx.createGain();
    gSub.gain.value = 0.42;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 6.5;
    lp.frequency.setValueAtTime(Math.max(160, freq * 1.5), time);
    lp.frequency.exponentialRampToValueAtTime(Math.min(2200, freq * 12), time + 0.02);
    lp.frequency.exponentialRampToValueAtTime(Math.max(210, freq * 2.2), time + 0.16);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.driveCurve;
    shaper.oversample = '2x';

    const env = ctx.createGain();
    const endAt = time + Math.max(0.2, dur + 0.1);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.58, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.36, time + Math.min(0.12, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, endAt);

    main.connect(gMain);
    sub.connect(gSub);
    gMain.connect(lp);
    gSub.connect(lp);
    lp.connect(shaper);
    shaper.connect(env);
    this.route(env, vol, 0, { chorus: 0.12 });

    const stopAt = endAt + 0.03;
    main.start(time);
    sub.start(time);
    main.stop(stopAt);
    sub.stop(stopAt);
  }

  playHighMod80s(freq: number, time: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    const vib = ctx.createOscillator();
    vib.type = 'sine';
    vib.frequency.setValueAtTime(5.6, time);
    const vibGain = ctx.createGain();
    vibGain.gain.setValueAtTime(freq * 0.012, time);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(680, time);

    const modFilter = ctx.createBiquadFilter();
    modFilter.type = 'bandpass';
    modFilter.Q.value = 3.2;
    modFilter.frequency.setValueAtTime(Math.min(5200, freq * 2.2), time);

    const fLfo = ctx.createOscillator();
    fLfo.type = 'triangle';
    fLfo.frequency.setValueAtTime(3.4, time);
    const fLfoGain = ctx.createGain();
    fLfoGain.gain.setValueAtTime(950, time);
    fLfo.connect(fLfoGain);
    fLfoGain.connect(modFilter.frequency);

    const env = ctx.createGain();
    const endAt = time + Math.max(0.28, dur + 0.24);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.38, time + 0.025);
    env.gain.exponentialRampToValueAtTime(0.24, time + Math.max(0.14, dur * 0.75));
    env.gain.exponentialRampToValueAtTime(0.0001, endAt);

    osc.connect(hp);
    hp.connect(modFilter);
    modFilter.connect(env);
    this.route(env, vol, 0.7, { chorus: 0.35, delay: 0.55 });

    const stopAt = endAt + 0.04;
    osc.start(time);
    vib.start(time);
    fLfo.start(time);
    osc.stop(stopAt);
    vib.stop(stopAt);
    fLfo.stop(stopAt);
  }

  playElectricGuitar(freq: number, time: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'triangle';
    o1.frequency.setValueAtTime(freq, time);
    o2.frequency.setValueAtTime(freq * 1.003, time);

    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.driveCurve;
    shaper.oversample = '2x';

    const cab = ctx.createBiquadFilter();
    cab.type = 'lowpass';
    cab.frequency.setValueAtTime(Math.min(4400, freq * 7.5), time);
    cab.frequency.exponentialRampToValueAtTime(Math.max(900, freq * 2.3), time + dur + 0.16);
    cab.Q.value = 1.5;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.42, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.2, time + Math.min(0.14, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.25, dur + 0.22));

    o1.connect(mix);
    o2.connect(mix);
    mix.connect(shaper);
    shaper.connect(cab);
    cab.connect(env);
    this.route(env, vol, 0.7);

    const stopAt = time + Math.max(0.28, dur + 0.25);
    o1.start(time);
    o2.start(time);
    o1.stop(stopAt);
    o2.stop(stopAt);
  }

  playAcousticGuitar(freq: number, time: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'triangle';
    o2.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, time);
    o2.frequency.setValueAtTime(freq * 2, time);

    const g1 = ctx.createGain();
    g1.gain.value = 0.75;
    const g2 = ctx.createGain();
    g2.gain.value = 0.16;

    const body = ctx.createBiquadFilter();
    body.type = 'peaking';
    body.frequency.value = 230;
    body.gain.value = 5;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(5000, time);
    lp.frequency.exponentialRampToValueAtTime(1050, time + Math.max(0.32, dur + 0.25));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.55, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.16, time + 0.18);
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.38, dur + 0.35));

    o1.connect(g1);
    o2.connect(g2);
    g1.connect(body);
    g2.connect(body);
    body.connect(lp);
    lp.connect(env);
    this.route(env, vol, 0.65);

    const pluck = ctx.createBufferSource();
    pluck.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2900;
    const pEnv = ctx.createGain();
    pEnv.gain.setValueAtTime(0.16, time);
    pEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.02);
    pluck.connect(bp);
    bp.connect(pEnv);
    this.route(pEnv, vol, 0);

    const stopAt = time + Math.max(0.42, dur + 0.38);
    o1.start(time);
    o2.start(time);
    pluck.start(time);
    o1.stop(stopAt);
    o2.stop(stopAt);
    pluck.stop(time + 0.025);
  }

  playBass(freq: number, time: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const sub = ctx.createOscillator();
    const body = ctx.createOscillator();
    sub.type = 'sine';
    body.type = 'sawtooth';
    sub.frequency.setValueAtTime(freq, time);
    body.frequency.setValueAtTime(freq, time);

    const gSub = ctx.createGain();
    gSub.gain.value = 0.68;
    const gBody = ctx.createGain();
    gBody.gain.value = 0.34;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(1150, freq * 8), time);
    lp.frequency.exponentialRampToValueAtTime(Math.max(220, freq * 2.4), time + 0.16);
    lp.Q.value = 2.0;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.72, time + 0.01);
    env.gain.exponentialRampToValueAtTime(0.46, time + Math.min(0.12, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.2, dur + 0.12));

    sub.connect(gSub);
    gSub.connect(env);
    body.connect(gBody);
    gBody.connect(lp);
    lp.connect(env);
    this.route(env, vol, 0);

    const stopAt = time + Math.max(0.22, dur + 0.15);
    sub.start(time);
    body.start(time);
    sub.stop(stopAt);
    body.stop(stopAt);
  }

  playPiano(freq: number, time: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    carrier.type = 'sine';
    mod.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);
    mod.frequency.setValueAtTime(freq * 2, time);

    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(freq * 1.35, time);
    modGain.gain.exponentialRampToValueAtTime(0.01, time + 0.28);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.46, time + 0.009);
    env.gain.exponentialRampToValueAtTime(0.22, time + Math.max(0.2, dur * 0.7));
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.4, dur + 0.35));

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    this.route(env, vol, 0.8);

    const stopAt = time + Math.max(0.44, dur + 0.38);
    carrier.start(time);
    mod.start(time);
    carrier.stop(stopAt);
    mod.stop(stopAt);
  }

  playSynth(freq: number, time: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, time);
    o2.frequency.setValueAtTime(freq, time);
    o1.detune.setValueAtTime(-8, time);
    o2.detune.setValueAtTime(8, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5400, freq * 8), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(700, freq * 2.2), time + Math.max(0.18, dur));
    filter.Q.value = 3.0;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.34, time + 0.014);
    env.gain.exponentialRampToValueAtTime(0.22, time + Math.max(0.12, dur * 0.75));
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.22, dur + 0.18));

    o1.connect(filter);
    o2.connect(filter);
    filter.connect(env);
    this.route(env, vol, 0.85);

    const stopAt = time + Math.max(0.25, dur + 0.22);
    o1.start(time);
    o2.start(time);
    o1.stop(stopAt);
    o2.stop(stopAt);
  }

  playPad(freq: number, time: number, dur: number, vol: number) {
    const ctx = this.ctx;
    const detunes = [-10, 0, 10];
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1550, time);
    lp.Q.value = 0.8;

    const env = ctx.createGain();
    const attack = Math.min(0.16, dur * 0.45);
    const totalDur = Math.max(0.55, dur + 0.48);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.22, time + attack);
    env.gain.setValueAtTime(0.2, time + Math.max(attack + 0.05, dur));
    env.gain.exponentialRampToValueAtTime(0.0001, time + totalDur);

    lp.connect(env);
    this.route(env, vol, 1.15);

    detunes.forEach((dt, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 1 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      osc.detune.setValueAtTime(dt, time);
      osc.connect(lp);
      osc.start(time);
      osc.stop(time + totalDur + 0.04);
    });
  }

  playDrum(id: number, time: number, vol: number) {
    const ctx = this.ctx;
    if (id === 36) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, time);
      osc.frequency.exponentialRampToValueAtTime(44, time + 0.11);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.95, time);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);
      osc.connect(env);
      this.route(env, vol, 0);
      osc.start(time);
      osc.stop(time + 0.32);
    } else if (id === 35) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(98, time);
      osc.frequency.exponentialRampToValueAtTime(36, time + 0.13);
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.driveCurve;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 180;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.92, time);
      env.gain.exponentialRampToValueAtTime(0.45, time + 0.18);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.58);
      osc.connect(shaper);
      shaper.connect(lp);
      lp.connect(env);
      this.route(env, vol, 0);
      osc.start(time);
      osc.stop(time + 0.62);
    } else if (id === 38) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1150;
      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.55, time);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
      noise.connect(hp);
      hp.connect(nEnv);
      this.route(nEnv, vol, 0.5);

      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(195, time);
      body.frequency.exponentialRampToValueAtTime(112, time + 0.08);
      const bEnv = ctx.createGain();
      bEnv.gain.setValueAtTime(0.48, time);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);
      body.connect(bEnv);
      this.route(bEnv, vol, 0.2);

      noise.start(time);
      body.start(time);
      noise.stop(time + 0.2);
      body.stop(time + 0.13);
    } else if (id === 39) {
      [0, 0.01, 0.02, 0.03].forEach((off, i) => {
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1380;
        bp.Q.value = 1.4;
        const env = ctx.createGain();
        const isLast = i === 3;
        env.gain.setValueAtTime(isLast ? 0.58 : 0.34, time + off);
        env.gain.exponentialRampToValueAtTime(0.0001, time + off + (isLast ? 0.2 : 0.03));
        noise.connect(bp);
        bp.connect(env);
        this.route(env, vol, 0.7);
        noise.start(time + off);
        noise.stop(time + off + (isLast ? 0.22 : 0.035));
      });
    } else if (id === 42 || id === 46) {
      const isOpen = id === 46;
      const decay = isOpen ? 0.34 : 0.06;
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7400;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 10200;
      bp.Q.value = 0.9;
      const env = ctx.createGain();
      env.gain.setValueAtTime(isOpen ? 0.32 : 0.28, time);
      env.gain.exponentialRampToValueAtTime(0.0001, time + decay);
      noise.connect(hp);
      hp.connect(bp);
      bp.connect(env);
      this.route(env, vol, isOpen ? 0.45 : 0.1);
      noise.start(time);
      noise.stop(time + decay + 0.02);
    } else if (id === 45) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185, time);
      osc.frequency.exponentialRampToValueAtTime(92, time + 0.16);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.75, time);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);
      osc.connect(env);
      this.route(env, vol, 0.35);
      osc.start(time);
      osc.stop(time + 0.3);
    } else if (id === 37) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(620, time);
      osc.frequency.exponentialRampToValueAtTime(410, time + 0.03);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1750;
      bp.Q.value = 3.0;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.65, time);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
      osc.connect(env);
      this.route(env, vol, 0.25);

      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;
      const cEnv = ctx.createGain();
      cEnv.gain.setValueAtTime(0.4, time);
      cEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.02);
      click.connect(bp);
      bp.connect(cEnv);
      this.route(cEnv, vol, 0.2);

      osc.start(time);
      click.start(time);
      osc.stop(time + 0.06);
      click.stop(time + 0.025);
    } else if (id === 70) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 5800;
      bp.Q.value = 2.2;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(0.28, time + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.095);
      noise.connect(bp);
      bp.connect(env);
      this.route(env, vol, 0.2);
      noise.start(time);
      noise.stop(time + 0.11);
    } else if (id === 49) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4200;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.42, time);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 1.1);
      noise.connect(hp);
      hp.connect(env);
      this.route(env, vol, 0.9);
      noise.start(time);
      noise.stop(time + 1.15);
    }
  }

  playClick(time: number, accent = false) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, time);
    const env = ctx.createGain();
    env.gain.setValueAtTime(accent ? 0.28 : 0.16, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.04);
  }
}

function encodeWavBlob(buffer: AudioBuffer): Blob {
  const numCh = buffer.numberOfChannels;
  const sr = buffer.sampleRate;
  const len = buffer.length * numCh * 2 + 44;
  const view = new DataView(new ArrayBuffer(len));
  const str = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  str(0, 'RIFF');
  view.setUint32(4, len - 8, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  str(36, 'data');
  view.setUint32(40, len - 44, true);

  const chs = Array.from({ length: numCh }, (_, c) => buffer.getChannelData(c));
  let pos = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, chs[c][i]));
      view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      pos += 2;
    }
  }
  return new Blob([view], { type: 'audio/wav' });
}

export async function renderProjectToWavBlob(project: StudioProject): Promise<Blob> {
  const sr = 44100;
  const totalSteps = project.bars * 16;
  const stepDur = 60 / project.bpm / 4;
  const loops = 2;
  const totalSec = loops * totalSteps * stepDur + 1.4;

  const offCtx = new OfflineAudioContext(2, Math.ceil(sr * totalSec), sr);
  const offEng = new SoundEngine(offCtx, project.reverb);
  const anySolo = project.tracks.some((t) => t.solo);

  for (let rep = 0; rep < loops; rep++) {
    const repOff = rep * totalSteps * stepDur;
    for (const t of project.tracks) {
      if (t.muted || (anySolo && !t.solo)) continue;
      for (const n of t.notes) {
        if (n.step >= totalSteps) continue;
        const dur = Math.max(stepDur * 1.15, (n.len || 1) * stepDur * 0.96);
        offEng.playNote(t.instrument, n.midi, repOff + n.step * stepDur + 0.02, dur, t.volume);
      }
    }
  }

  const rendered = await offCtx.startRendering();
  return encodeWavBlob(rendered);
}
