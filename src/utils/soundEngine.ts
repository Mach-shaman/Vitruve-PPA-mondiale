import type { MoodState } from '../types/ppa';

// Musical scales (Hz) so every interaction sounds harmonious & never robotic
const PENTATONIC_HOVER_HZ = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1318.51]; // D major pentatonic
const LYDIAN_SELECT_HZ = [293.66, 329.63, 369.99, 415.3, 440.0, 493.88, 554.37, 587.33, 659.25, 739.99, 880.0];
const MINOR_SELECT_HZ = [196.0, 220.0, 233.08, 261.63, 293.66, 311.13, 349.23];

/**
 * Studio-grade procedural Web Audio DSP engine:
 * - Real stereo algorithmic Convolution Reverb (3.2s velvet observatory hall IR)
 * - Master dynamics compressor + silky high-frequency air polish
 * - Physical-modeling concert harp / crystal singing bowls / cinematic pads
 * - Authentic stereo howling wind + wooden campfire crackle at -100% Fin du Monde
 * - Velvet binaural spatial rotation shimmer while orbiting the 3D Being of Light
 */
class VitruveSoundEngine {
  private ctx: AudioContext | null = null;
  private dryBus: GainNode | null = null;
  private wetBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private lastHoverAt = 0;
  private hoverStep = 0;

  // Stabilité des changements d'humeur : une seule invite sonore claire par
  // état stabilisé (pas de rafale de soundscapes pendant un drag du slider).
  private moodShiftTimerId: number | null = null;
  private moodShiftPending: MoodState | null = null;
  private lastPlayedMood: MoodState | null = null;
  private moodShiftCalls: GainNode[] = [];

  // Continuous velvet 3D orbital rotation spatial layer
  private orbitInitialized = false;
  private orbitMasterGain: GainNode | null = null;
  private orbitPanner: StereoPannerNode | null = null;
  private orbitAirFilter: BiquadFilterNode | null = null;
  private orbitBowlOscA: OscillatorNode | null = null;
  private orbitBowlOscB: OscillatorNode | null = null;
  private orbitBowlGain: GainNode | null = null;

  // Continuous realistic crackling campfire loop (active in -65%..-100% Fin du Monde mode)
  private campfireInitialized = false;
  private campfireMasterGain: GainNode | null = null;
  private campfireIntensity = 0;
  private crackleTimerId: number | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Master studio bus: silky high-shelf warmth -> gentle compressor -> destination
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.18;

      const warmth = ctx.createBiquadFilter();
      warmth.type = 'lowpass';
      warmth.frequency.value = 9500;
      warmth.Q.value = 0.5;

      const masterOut = ctx.createGain();
      masterOut.gain.value = 0.92;

      warmth.connect(compressor);
      compressor.connect(masterOut);
      masterOut.connect(ctx.destination);

      // Dry bus
      const dryBus = ctx.createGain();
      dryBus.gain.value = 0.85;
      dryBus.connect(warmth);
      this.dryBus = dryBus;

      // Wet Stereo Convolution Reverb (3.2s lush cathedral / planetarium impulse response)
      const convolver = ctx.createConvolver();
      convolver.buffer = this.createVelvetReverbIR(ctx, 3.1, 2.8);

      const reverbTone = ctx.createBiquadFilter();
      reverbTone.type = 'lowpass';
      reverbTone.frequency.value = 4600;

      const wetBus = ctx.createGain();
      wetBus.gain.value = 0.58;

      wetBus.connect(convolver);
      convolver.connect(reverbTone);
      reverbTone.connect(warmth);
      this.wetBus = wetBus;

      // Shared 3s smooth pink-white noise buffer for air, wind, plucks & fire crackle
      this.noiseBuffer = this.createPinkNoiseBuffer(ctx, 3.0);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createVelvetReverbIR(ctx: AudioContext, durationS: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationS);
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // Soft pre-delay fade-in (12ms) + smooth exponential velvet tail
        const fadeIn = Math.min(1, i / (ctx.sampleRate * 0.015));
        const env = fadeIn * Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        // Progressive high-frequency damping over time like a real stone dome
        const damp = 0.35 * (1 - t * 0.72) + 0.04;
        lp += (white - lp) * damp;
        data[i] = lp * env;
      }
    }
    return ir;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationS: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationS);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const out = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      out[i] = (b0 + b1 + b2 + b3 + w * 0.08) * 0.14;
    }
    return buf;
  }

  private connectDryWet(node: AudioNode, wetSend = 0.55): void {
    if (this.dryBus) {
      node.connect(this.dryBus);
    }
    if (this.wetBus && wetSend > 0) {
      const send = this.ctx!.createGain();
      send.gain.value = wetSend;
      node.connect(send);
      send.connect(this.wetBus);
    }
  }

  /**
   * Lush concert harp / quartz crystal pluck with stereo micro-detune,
   * subtle finger-pluck transient, harmonic bloom & cathedral reverb tail.
   */
  private playCrystalHarp(
    freq: number,
    delayS: number,
    durationS: number,
    volume: number,
    pan = 0,
    wetSend = 0.75,
    bus?: GainNode
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delayS;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), t0);
    if (bus) {
      panner.connect(bus);
    } else {
      this.connectDryWet(panner, wetSend);
    }

    // Filter sweeps gently downward like a real plucked string losing high harmonics
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(7200, freq * 6.5), t0);
    lp.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 1.45), t0 + durationS * 0.85);
    lp.Q.value = 0.9;
    lp.connect(panner);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(volume, t0 + 0.009);
    env.gain.exponentialRampToValueAtTime(volume * 0.34, t0 + durationS * 0.22);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + durationS);
    env.connect(lp);

    // Dual micro-detuned fundamental (warm chorus richness)
    const oscA = ctx.createOscillator();
    oscA.type = 'triangle';
    oscA.frequency.setValueAtTime(freq * 0.9982, t0);

    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.setValueAtTime(freq * 1.0018, t0);

    // Crystalline octave + gentle harmonic bell overtone
    const oscHarm = ctx.createOscillator();
    oscHarm.type = 'sine';
    oscHarm.frequency.setValueAtTime(freq * 2.0, t0);
    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.32, t0);
    harmGain.gain.exponentialRampToValueAtTime(0.02, t0 + durationS * 0.45);

    oscA.connect(env);
    oscB.connect(env);
    oscHarm.connect(harmGain);
    harmGain.connect(env);

    // Subtle organic 12ms string-pluck transient using filtered noise
    if (this.noiseBuffer) {
      const pluck = ctx.createBufferSource();
      pluck.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(Math.min(5000, freq * 3.2), t0);
      bp.Q.value = 2.4;
      const pGain = ctx.createGain();
      pGain.gain.setValueAtTime(volume * 0.38, t0);
      pGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.018);
      pluck.connect(bp);
      bp.connect(pGain);
      pGain.connect(panner);
      pluck.start(t0, Math.random() * 1.5, 0.03);
    }

    oscA.start(t0);
    oscB.start(t0);
    oscHarm.start(t0);
    oscA.stop(t0 + durationS + 0.04);
    oscB.stop(t0 + durationS + 0.04);
    oscHarm.stop(t0 + durationS + 0.04);
  }

  /**
   * Warm Hans Zimmer / Brian Eno cinematic bowed pad voice (detuned warm strings + sweeping LPF).
   */
  private playPadVoice(
    freq: number,
    delayS: number,
    durationS: number,
    volume: number,
    pan: number,
    dark = false,
    bus?: GainNode
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delayS;

    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, t0);
    if (bus) {
      panner.connect(bus);
    } else {
      this.connectDryWet(panner, 0.92);
    }

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(dark ? 180 : 340, t0);
    lp.frequency.exponentialRampToValueAtTime(dark ? 620 : 1850, t0 + durationS * 0.36);
    lp.frequency.exponentialRampToValueAtTime(dark ? 140 : 380, t0 + durationS);
    lp.Q.value = 1.2;
    lp.connect(panner);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(volume, t0 + durationS * 0.32);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + durationS);
    env.connect(lp);

    const detunes = [-7, 0, 7];
    for (const cents of detunes) {
      const osc = ctx.createOscillator();
      osc.type = dark ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      osc.detune.setValueAtTime(cents, t0);
      osc.connect(env);
      osc.start(t0);
      osc.stop(t0 + durationS + 0.05);
    }
  }

  private ensureOrbitGraph(ctx: AudioContext): void {
    if (this.orbitInitialized || !this.noiseBuffer) return;
    this.orbitInitialized = true;

    // 1. Velvet silk airflow (soft pink noise through gentle musical bandpass)
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = this.noiseBuffer;
    airSrc.loop = true;

    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 460;
    airFilter.Q.value = 1.1;

    // 2. Ethereal singing crystal bowl shimmer (two gently beating pure sines, zero buzz!)
    const bowlA = ctx.createOscillator();
    bowlA.type = 'sine';
    bowlA.frequency.value = 293.66; // D4

    const bowlB = ctx.createOscillator();
    bowlB.type = 'sine';
    bowlB.frequency.value = 440.8; // A4 with warm 0.8Hz crystal shimmer beating

    const bowlGain = ctx.createGain();
    bowlGain.gain.value = 0.04;

    const panner = ctx.createStereoPanner();
    panner.pan.value = 0;

    const master = ctx.createGain();
    master.gain.value = 0.0001;

    airSrc.connect(airFilter);
    airFilter.connect(panner);

    bowlA.connect(bowlGain);
    bowlB.connect(bowlGain);
    bowlGain.connect(panner);

    panner.connect(master);
    // Route through BOTH dry & lush cathedral reverb so spinning feels truly cinematic & 3D!
    this.connectDryWet(master, 0.88);

    airSrc.start();
    bowlA.start();
    bowlB.start();

    this.orbitAirFilter = airFilter;
    this.orbitBowlOscA = bowlA;
    this.orbitBowlOscB = bowlB;
    this.orbitBowlGain = bowlGain;
    this.orbitPanner = panner;
    this.orbitMasterGain = master;
  }

  /**
   * Drives a silky binaural crystal-bowl & velvet-air shimmer while orbiting the 3D character.
   */
  public updateOrbitAudio(
    angularSpeed: number,
    azimuthRad: number,
    moodIntensity: number
  ): void {
    if (this.muted) {
      if (this.orbitMasterGain && this.ctx) {
        this.orbitMasterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      return;
    }

    const speed = Math.min(angularSpeed, 8.0);
    if (speed < 0.04 && !this.orbitInitialized) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureOrbitGraph(ctx);

    const now = ctx.currentTime;
    const normSpeed = Math.min(1.0, Math.max(0, (speed - 0.04) / 3.2));
    const targetGain = normSpeed > 0.008 ? 0.004 + Math.pow(normSpeed, 0.9) * 0.14 : 0.0001;

    // Smooth stereo binaural pan matching character's 3D rotation
    const pan = Math.sin(azimuthRad) * 0.72;
    const cutoff = Math.max(220, 340 + normSpeed * 1150 + moodIntensity * 140);
    // Musical root glides smoothly between D4 (prosperity) and A3 (crisis)
    const rootHz = 246.94 + (moodIntensity + 1) * 38.0 + normSpeed * 22.0;

    this.orbitMasterGain?.gain.setTargetAtTime(targetGain, now, 0.075);
    this.orbitPanner?.pan.setTargetAtTime(pan, now, 0.07);
    this.orbitAirFilter?.frequency.setTargetAtTime(cutoff, now, 0.075);
    this.orbitBowlOscA?.frequency.setTargetAtTime(rootHz, now, 0.1);
    this.orbitBowlOscB?.frequency.setTargetAtTime(rootHz * 1.5015, now, 0.1);
    this.orbitBowlGain?.gain.setTargetAtTime(0.03 + normSpeed * 0.095, now, 0.08);
  }

  private ensureCampfireGraph(ctx: AudioContext): void {
    if (this.campfireInitialized || !this.noiseBuffer) return;
    this.campfireInitialized = true;

    const master = ctx.createGain();
    master.gain.value = 0.0001;

    const panner = ctx.createStereoPanner();
    panner.pan.value = -0.32; // Matches campfire brazier on the left side of the tent

    panner.connect(master);
    this.connectDryWet(master, 0.26);

    // Layer 1: Warm low hearth flame roar (soft brown-pink noise modulated by slow flame LFO)
    const roarSrc = ctx.createBufferSource();
    roarSrc.buffer = this.noiseBuffer;
    roarSrc.loop = true;

    const roarLp = ctx.createBiquadFilter();
    roarLp.type = 'lowpass';
    roarLp.frequency.value = 185;
    roarLp.Q.value = 0.8;

    const roarGain = ctx.createGain();
    roarGain.gain.value = 0.42;

    const flameLfo = ctx.createOscillator();
    flameLfo.type = 'sine';
    flameLfo.frequency.value = 1.65;
    const flameLfoDepth = ctx.createGain();
    flameLfoDepth.gain.value = 0.14;
    flameLfo.connect(flameLfoDepth);
    flameLfoDepth.connect(roarGain.gain);

    roarSrc.connect(roarLp);
    roarLp.connect(roarGain);
    roarGain.connect(panner);

    // Layer 2: Gentle ember bed sizzle & warm air draft (900-2400 Hz)
    const hissSrc = ctx.createBufferSource();
    hissSrc.buffer = this.noiseBuffer;
    hissSrc.loop = true;

    const hissBp = ctx.createBiquadFilter();
    hissBp.type = 'bandpass';
    hissBp.frequency.value = 1350;
    hissBp.Q.value = 0.7;

    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.085;

    hissSrc.connect(hissBp);
    hissBp.connect(hissGain);
    hissGain.connect(panner);

    roarSrc.start();
    hissSrc.start(0, 0.7);
    flameLfo.start();

    this.campfireMasterGain = master;
  }

  private scheduleNextCrackle(): void {
    if (this.crackleTimerId !== null) {
      window.clearTimeout(this.crackleTimerId);
      this.crackleTimerId = null;
    }
    if (this.muted || this.campfireIntensity < 0.05) {
      return;
    }

    // Burst 1 to 3 crisp organic wood/sap crackles per tick
    const burstCount = Math.random() < 0.35 ? 2 + (Math.random() < 0.3 ? 1 : 0) : 1;
    for (let i = 0; i < burstCount; i++) {
      this.triggerWoodCrackle(i * (0.015 + Math.random() * 0.045));
    }

    // Organic irregular timing (faster denser crackling as fire burns hotter at -100%)
    const baseDelayMs = 70 + Math.random() * (240 - this.campfireIntensity * 95);
    this.crackleTimerId = window.setTimeout(() => {
      this.crackleTimerId = null;
      this.scheduleNextCrackle();
    }, baseDelayMs);
  }

  private triggerWoodCrackle(delayS: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || this.campfireIntensity < 0.05) return;
    const t0 = ctx.currentTime + delayS;
    const intensity = this.campfireIntensity;

    const isDeepWoodSnap = Math.random() < 0.24;

    // Crisp transient pop buffer (short filtered impulse mimicking bursting wood sap pockets)
    const popSrc = ctx.createBufferSource();
    popSrc.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    if (isDeepWoodSnap) {
      bp.frequency.setValueAtTime(780 + Math.random() * 720, t0);
      bp.Q.value = 2.4;
    } else {
      bp.frequency.setValueAtTime(2400 + Math.random() * 4200, t0);
      bp.Q.value = 1.4;
    }

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = isDeepWoodSnap ? 320 : 1200;

    const dur = isDeepWoodSnap ? 0.018 + Math.random() * 0.018 : 0.005 + Math.random() * 0.011;
    const peak = (isDeepWoodSnap ? 0.24 : 0.16 + Math.random() * 0.26) * intensity;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.0012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(-0.32 + (Math.random() - 0.5) * 0.28, t0);

    popSrc.connect(hp);
    hp.connect(bp);
    bp.connect(g);
    g.connect(pan);
    this.connectDryWet(pan, 0.22);
    popSrc.start(t0, Math.random() * 2.4, dur + 0.015);
  }

  /**
   * Smoothly fades the continuous crackling survival campfire in/out with `survivalFactor` [0..1].
   */
  public setCampfireIntensity(survivalFactor: number): void {
    const clamped = Math.max(0, Math.min(1, survivalFactor));
    const wasActive = this.campfireIntensity >= 0.05;
    this.campfireIntensity = clamped;

    if (this.muted || clamped < 0.05) {
      if (this.campfireMasterGain && this.ctx) {
        this.campfireMasterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.18);
      }
      if (this.crackleTimerId !== null) {
        window.clearTimeout(this.crackleTimerId);
        this.crackleTimerId = null;
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureCampfireGraph(ctx);

    const targetGain = 0.06 + Math.pow(clamped, 0.85) * 0.34;
    this.campfireMasterGain?.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.25);

    if (!wasActive || this.crackleTimerId === null) {
      this.scheduleNextCrackle();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted && this.ctx) {
      if (this.moodShiftTimerId !== null) {
        window.clearTimeout(this.moodShiftTimerId);
        this.moodShiftTimerId = null;
        this.moodShiftPending = null;
      }
      if (this.orbitMasterGain) {
        this.orbitMasterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
      }
      if (this.campfireMasterGain) {
        this.campfireMasterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      if (this.crackleTimerId !== null) {
        window.clearTimeout(this.crackleTimerId);
        this.crackleTimerId = null;
      }
    }
    if (!this.muted) {
      this.playUiTick();
      if (this.campfireIntensity >= 0.05) {
        this.setCampfireIntensity(this.campfireIntensity);
      }
    }
    return this.muted;
  }

  /**
   * Invite sonore de changement d'humeur — scheduling « stabilisation ».
   * Pendant un drag rapide du slider, l'état d'humeur scintille (A→B→A→B…) :
   * on n'attend que le DERNIER état (slider arrêté ~340 ms) pour jouer UNE
   * seule invite. Revenir à l'état précédemment joué ne sonne pas (pas de
   * changement réel). Les soundscapes précédents sont atténués (duck) pour
   * que chaque transition reste distinctly audible.
   */
  public playMoodShift(mood: MoodState): void {
    // Même état déjà en attente : on garde le timer existant (une seule jouera).
    if (this.moodShiftPending === mood && this.moodShiftTimerId !== null) return;
    this.moodShiftPending = mood;
    if (this.moodShiftTimerId !== null) {
      window.clearTimeout(this.moodShiftTimerId);
    }
    this.moodShiftTimerId = window.setTimeout(() => {
      this.moodShiftTimerId = null;
      const settled = this.moodShiftPending;
      this.moodShiftPending = null;
      if (!settled) return;
      // Retour à l'état déjà entendu : pas de changement => pas de son.
      if (settled === this.lastPlayedMood) return;
      this.lastPlayedMood = settled;
      this.playMoodShiftNow(settled);
    }, 340);
  }

  /**
   * Crée le bus de l'invite courante et atténue en 0,3 s les soundscapes
   * précédents encore en train de sonner (fin des mélanges superposés).
   */
  private beginMoodShiftCall(): GainNode | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    const now = ctx.currentTime;

    // Duck des invites précédentes
    const old = this.moodShiftCalls;
    this.moodShiftCalls = [];
    for (const g of old) {
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      } catch {
        /* node déjà libéré */
      }
    }
    if (old.length > 0) {
      window.setTimeout(() => {
        for (const g of old) {
          try {
            g.disconnect();
          } catch {
            /* déjà déconnecté */
          }
        }
      }, 1600);
    }

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.exponentialRampToValueAtTime(1, now + 0.06);
    this.connectDryWet(bus, 0.82);
    this.moodShiftCalls.push(bus);
    return bus;
  }

  private playMoodShiftNow(mood: MoodState): void {
    const bus = this.beginMoodShiftCall();
    if (!bus) return;

    switch (mood) {
      case 'prospere': {
        // Radiant celestial Lydian choir pad + shimmering stereo concert harp bloom
        this.playPadVoice(146.83, 0.0, 2.2, 0.065, -0.35, false, bus); // D3
        this.playPadVoice(220.0, 0.05, 2.2, 0.055, 0.35, false, bus);  // A3
        this.playPadVoice(369.99, 0.1, 2.0, 0.042, 0.0, false, bus);   // F#4
        const notes = [587.33, 739.99, 880.0, 1108.73, 1318.51];
        notes.forEach((hz, idx) => {
          this.playCrystalHarp(hz, idx * 0.07, 1.45, 0.072 - idx * 0.006, -0.5 + idx * 0.25, 0.85, bus);
        });
        break;
      }
      case 'croissance': {
        // Warm uplifting crystal harp triad + soft airy pad
        this.playPadVoice(220.0, 0.0, 1.5, 0.048, -0.25, false, bus);
        this.playCrystalHarp(440.0, 0.0, 1.15, 0.07, -0.35, 0.8, bus);
        this.playCrystalHarp(554.37, 0.08, 1.2, 0.065, 0.0, 0.8, bus);
        this.playCrystalHarp(659.25, 0.16, 1.35, 0.06, 0.35, 0.85, bus);
        break;
      }
      case 'equilibre': {
        // Serene quartz crystal singing bowl fifth (natural acoustic warmth)
        this.playCrystalHarp(293.66, 0.0, 1.5, 0.068, -0.2, 0.85, bus);
        this.playCrystalHarp(440.0, 0.06, 1.55, 0.058, 0.2, 0.85, bus);
        break;
      }
      case 'erosion': {
        // Melancholic cello-like bowed minor descent
        this.playPadVoice(146.83, 0.0, 1.5, 0.055, -0.2, true, bus);
        this.playCrystalHarp(349.23, 0.0, 1.05, 0.06, 0.2, 0.72, bus);  // F4
        this.playCrystalHarp(293.66, 0.13, 1.25, 0.065, -0.2, 0.78, bus); // D4
        break;
      }
      case 'tension': {
        // Cinematic dark cello/brass low Braaam swell + subtle low heartbeat thump
        this.playPadVoice(98.0, 0.0, 1.55, 0.085, -0.3, true, bus);    // G2
        this.playPadVoice(103.83, 0.04, 1.5, 0.062, 0.3, true, bus);   // G#2 subtle tension
        this.playSoftThump(74, 0.0, 0.14, bus);
        this.playSoftThump(64, 0.24, 0.1, bus);
        break;
      }
      case 'effondrement': {
        // Fin du Monde : vent désolé + drone sombre (le feu crépite en continu
        // via setCampfireIntensity — pas de double couche de craquements ici).
        this.playApocalypseSoundscape(bus);
        break;
      }
    }
  }

  private playSoftThump(startHz: number, delayS: number, vol: number, bus?: GainNode): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delayS;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, t0);
    osc.frequency.exponentialRampToValueAtTime(34, t0 + 0.24);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);

    osc.connect(g);
    if (bus) {
      g.connect(bus);
    } else {
      this.connectDryWet(g, 0.35);
    }
    osc.start(t0);
    osc.stop(t0 + 0.3);
  }

  private playApocalypseSoundscape(bus?: GainNode): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t0 = ctx.currentTime;
    const dur = 2.4;

    // 1. Deep desolate cinematic low drone
    this.playPadVoice(65.41, 0.0, dur, 0.09, 0.0, true, bus); // C2

    // 2. Two cross-panned stereo howling arctic wind streams
    for (const side of [-0.65, 0.65]) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3.8;
      const startF = side < 0 ? 380 : 540;
      const midF = side < 0 ? 640 : 290;
      bp.frequency.setValueAtTime(startF, t0);
      bp.frequency.exponentialRampToValueAtTime(midF, t0 + dur * 0.48);
      bp.frequency.exponentialRampToValueAtTime(190, t0 + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.11, t0 + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(side, t0);
      panner.pan.linearRampToValueAtTime(-side * 0.6, t0 + dur);

      src.connect(bp);
      bp.connect(g);
      g.connect(panner);
      if (bus) {
        panner.connect(bus);
      } else {
        this.connectDryWet(panner, 0.78);
      }
      src.start(t0, Math.random() * 1.2, dur + 0.05);
    }

    // 3. Craquements de feu : délégués à la boucle continue campfire
    // (setCampfireIntensity) pour éviter la double couche sonore.
  }

  /**
   * Musical concert harp & quartz crystal select chime mapped to a harmonious scale.
   */
  public playNeuronSelect(scorePct: number): void {
    const scale = scorePct >= 0 ? LYDIAN_SELECT_HZ : MINOR_SELECT_HZ;
    const norm =
      scorePct >= 0
        ? Math.min(1, scorePct / 140)
        : Math.max(0, Math.min(1, (scorePct + 70) / 70));
    const idx = Math.min(scale.length - 1, Math.floor(norm * scale.length));
    const root = scale[idx];
    const pan = (Math.random() - 0.5) * 0.35;

    this.playCrystalHarp(root, 0.0, 1.05, 0.095, pan, 0.8);
    this.playCrystalHarp(root * 1.5, 0.045, 0.95, 0.048, -pan * 0.7, 0.85);
  }

  /**
   * Delicate pentatonic crystal wind-chime whisper when gliding over 3D currency spheres.
   */
  public playNeuronHover(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastHoverAt < 90) return;
    this.lastHoverAt = nowMs;

    const hz = PENTATONIC_HOVER_HZ[this.hoverStep % PENTATONIC_HOVER_HZ.length];
    this.hoverStep = (this.hoverStep + 1 + Math.floor(Math.random() * 2)) % PENTATONIC_HOVER_HZ.length;
    const pan = (Math.random() - 0.5) * 0.55;
    this.playCrystalHarp(hz, 0.0, 0.42, 0.036, pan, 0.82);
  }

  /**
   * Cascading stereo concert harp arpeggio when switching Reference Currency.
   */
  public playRebase(): void {
    const notes = [369.99, 440.0, 587.33, 739.99];
    notes.forEach((hz, i) => {
      this.playCrystalHarp(hz, i * 0.055, 1.1, 0.072, -0.45 + i * 0.3, 0.82);
    });
  }

  /**
   * Apple-grade ultra-tactile acoustic wood/glass micro-thock (zero robotic beep!).
   */
  public playUiTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime;

    // Warm resonant wooden body click (pitched short impulse 220Hz -> 95Hz in 18ms)
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, t0);
    osc.frequency.exponentialRampToValueAtTime(92, t0 + 0.022);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.085, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.028);

    osc.connect(g);
    this.connectDryWet(g, 0.12);
    osc.start(t0);
    osc.stop(t0 + 0.035);

    // Subtle crisp glass air tap
    if (this.noiseBuffer) {
      const tap = ctx.createBufferSource();
      tap.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3200;
      bp.Q.value = 2.0;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.04, t0);
      ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.01);
      tap.connect(bp);
      bp.connect(ng);
      this.connectDryWet(ng, 0.1);
      tap.start(t0, Math.random() * 1.5, 0.02);
    }
  }

  /**
   * Silky stereo Doppler velvet whoosh + airy crystal sigh on camera preset transitions.
   */
  public playCameraGlide(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t0 = ctx.currentTime;
    const dur = 0.52;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(240, t0);
    bp.frequency.exponentialRampToValueAtTime(1280, t0 + dur * 0.45);
    bp.frequency.exponentialRampToValueAtTime(320, t0 + dur);
    bp.Q.value = 1.3;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.11, t0 + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(-0.45, t0);
    pan.pan.linearRampToValueAtTime(0.45, t0 + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(pan);
    this.connectDryWet(pan, 0.72);
    src.start(t0, Math.random() * 1.2, dur + 0.05);

    this.playCrystalHarp(587.33, 0.06, 0.72, 0.036, 0.2, 0.88);
  }

  /**
   * Crisp harmonic telemetry confirmation when live OECD SDMX data refreshes.
   */
  public playOecdSync(): void {
    this.playCrystalHarp(587.33, 0.0, 0.75, 0.062, -0.25, 0.78);
    this.playCrystalHarp(880.0, 0.09, 0.95, 0.068, 0.25, 0.85);
  }
}

export const soundEngine = new VitruveSoundEngine();
