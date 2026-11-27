import type { GameEvent, GameEventType } from '@/core/events/GameEvents';
import { audioAssetMode, type AudioAssetMode } from './audioMode';

type Wave = OscillatorType;
type MusicTrack = 'menu' | 'in_game' | 'boss';
type StingerKind = 'win' | 'lose';

const MUSIC_PATHS: Record<MusicTrack, string> = {
  menu: '/sound_for_game/menu.ogg',
  in_game: '/sound_for_game/in_game.ogg',
  boss: '/sound_for_game/champion_and_boss.ogg',
};

const STINGER_PATHS: Record<StingerKind, string> = {
  win: '/sound_for_game/win.ogg',
  lose: '/sound_for_game/lose.ogg',
};

const GATES: Partial<Record<GameEventType, number>> = {
  shoot: 0.045,
  enemyShoot: 0.08,
  enemyNew: 0.5,
  hit: 0.03,
  wall: 0.05,
  kill: 0.045,
  pickup: 0.05,
  heal: 0.1,
  hurt: 0.08,
  levelup: 0.5,
  gameover: 1,
  explosion: 0.08,
  bossSpawn: 1,
  bossAggro: 1,
  bossEnrage: 1,
  bossTelegraph: 0.25,
  bossSlam: 0.15,
  bossBlink: 0.15,
  bossVolley: 0.15,
  bossSummon: 0.4,
  bossZones: 0.4,
  bossReward: 1,
  endgameUnlocked: 1,
  taskStarted: 0.5,
  taskCompleted: 0.5,
  revive: 1,
  victory: 1,
  weatherChange: 1,
  dayPhase: 1,
  biomeChange: 1,
  metroWarning: 1,
  auraGained: 1,
  biomeEvent: 1,
};

const BUDGET_PER_BATCH = 10;

/**
 * Tiny procedural audio engine. All sounds are synthesized with Web Audio, so
 * the prototype ships without audio assets. The context is created lazily on
 * the first user gesture to satisfy browser autoplay policies.
 */
export class AudioManager {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private musicVolume = 0.7;
  private sfxVolume = 0.8;
  private listenerX = 0;
  private listenerY = 0;
  private musicNodes: OscillatorNode[] = [];
  private musicFilter: BiquadFilterNode | null = null;
  private musicTimer = 0;
  private musicSource: AudioBufferSourceNode | null = null;
  private musicGain: GainNode | null = null;
  private currentMusic: MusicTrack | null = null;
  private pendingMusic: MusicTrack | null = null;
  private musicRequest = 0;
  private stingerSource: AudioBufferSourceNode | null = null;
  private stingerGain: GainNode | null = null;
  private readonly musicBuffers = new Map<string, AudioBuffer>();
  private readonly musicLoads = new Map<
    string,
    Promise<AudioBuffer | null>
  >();
  private readonly lastPlayed = new Map<GameEventType, number>();
  private readonly assetMode: AudioAssetMode;

  constructor(muted = false) {
    this.muted = muted;
    this.assetMode = audioAssetMode(
      import.meta.env as unknown as Record<string, string | undefined>,
    );
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Must be called from a click/keydown handler. */
  unlock(): void {
    if (typeof window === 'undefined') return;

    if (!this.context) {
      const Ctor =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return;

      try {
        this.context = new Ctor();
      } catch {
        return;
      }

      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.context.destination);

      this.musicBus = this.context.createGain();
      this.musicBus.gain.value = this.musicVolume;
      this.musicBus.connect(this.master);

      this.sfxBus = this.context.createGain();
      this.sfxBus.gain.value = this.sfxVolume;
      this.sfxBus.connect(this.master);

      this.noiseBuffer = this.createNoiseBuffer(this.context);
    }

    if (this.context.state === 'suspended') {
      void this.context.resume();
    }

    const pending = this.pendingMusic;
    if (pending) {
      this.pendingMusic = null;
      void this.startMusicTrack(pending, 0.8);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(
        muted ? 0 : 0.8,
        this.context.currentTime,
        0.015,
      );
    }
  }

  setVolumes(music: number, sfx: number): void {
    this.musicVolume = Math.max(0, Math.min(1, music));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    if (!this.context) return;
    this.musicBus?.gain.setTargetAtTime(
      this.musicVolume,
      this.context.currentTime,
      0.05,
    );
    this.sfxBus?.gain.setTargetAtTime(
      this.sfxVolume,
      this.context.currentTime,
      0.05,
    );
  }

  /** Switches the looping music track with a crossfade. */
  playMusic(track: MusicTrack, fade = 0.9): void {
    if (this.currentMusic === track && this.musicSource) return;
    this.stopStinger(0.2);
    this.pendingMusic = track;
    if (!this.context || !this.musicBus) return;
    void this.startMusicTrack(track, fade);
  }

  /** Plays a one-shot victory/defeat stinger on the music bus. */
  playStinger(kind: StingerKind, fade = 0.15): void {
    if (!this.context || !this.musicBus) return;
    this.stopStinger(0.1);
    if (this.assetMode === 'procedural') {
      this.playSynthStinger(kind);
      return;
    }
    const request = this.musicRequest;
    void this.loadBuffer(STINGER_PATHS[kind]).then((buffer) => {
      if (
        !buffer ||
        !this.context ||
        !this.musicBus ||
        request !== this.musicRequest
      ) {
        return;
      }
      const source = this.context.createBufferSource();
      const gain = this.context.createGain();
      source.buffer = buffer;
      source.loop = false;
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(this.musicBus);
      const now = this.context.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(1, now + Math.max(0.03, fade));
      source.onended = () => {
        if (this.stingerSource === source) {
          this.stingerSource = null;
          this.stingerGain = null;
        }
        source.disconnect();
        gain.disconnect();
      };
      source.start();
      this.stingerSource = source;
      this.stingerGain = gain;
    });
  }

  /** Two-chord stinger for builds without .ogg files (VK hosting). */
  private playSynthStinger(kind: StingerKind): void {
    const ctx = this.context;
    const bus = this.musicBus;
    if (!ctx || !bus) return;

    const notes =
      kind === 'win' ? [523.25, 659.25, 783.99] : [392, 329.63, 261.63];
    const start = ctx.currentTime;

    notes.forEach((frequency, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.value = frequency;
      const at = start + index * 0.11;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(0.16, at + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
      oscillator.connect(gain);
      gain.connect(bus);
      oscillator.start(at);
      oscillator.stop(at + 0.6);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    });
  }

  private async startMusicTrack(
    track: MusicTrack,
    fade: number,
  ): Promise<void> {
    const request = ++this.musicRequest;
    if (this.assetMode === 'procedural') {
      this.currentMusic = track;
      this.pendingMusic = null;
      this.startMusic();
      return;
    }

    const buffer = await this.loadBuffer(MUSIC_PATHS[track]);
    if (!buffer) {
      if (request === this.musicRequest && this.pendingMusic === track) {
        // Files unavailable (VK hosting, network): keep the ambient bed.
        this.currentMusic = track;
        this.pendingMusic = null;
        this.startMusic();
      }
      return;
    }
    if (
      !this.context ||
      !this.musicBus ||
      request !== this.musicRequest ||
      this.pendingMusic !== track
    ) {
      return;
    }

    this.fadeOutMusic(fade);
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(this.musicBus);
    source.start();

    const now = this.context.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + Math.max(0.05, fade));

    this.musicSource = source;
    this.musicGain = gain;
    this.currentMusic = track;
    this.pendingMusic = null;
  }

  private fadeOutMusic(fade: number): void {
    const source = this.musicSource;
    const gain = this.musicGain;
    const ctx = this.context;
    this.musicSource = null;
    this.musicGain = null;
    if (!source || !gain || !ctx) return;

    const now = ctx.currentTime;
    const duration = Math.max(0.05, fade);
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
    gain.gain.linearRampToValueAtTime(0.0001, now + duration);
    try {
      source.stop(now + duration + 0.05);
    } catch {
      // Source has already ended.
    }
    window.setTimeout(() => {
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        // Already disconnected.
      }
    }, (duration + 0.1) * 1000);
  }

  private stopStinger(fade = 0.1): void {
    const source = this.stingerSource;
    const gain = this.stingerGain;
    const ctx = this.context;
    this.stingerSource = null;
    this.stingerGain = null;
    if (!source || !gain || !ctx) return;
    const now = ctx.currentTime;
    const duration = Math.max(0.03, fade);
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
    gain.gain.linearRampToValueAtTime(0.0001, now + duration);
    try {
      source.stop(now + duration + 0.05);
    } catch {
      // Source has already ended.
    }
  }

  private loadBuffer(path: string): Promise<AudioBuffer | null> {
    if (this.assetMode === 'procedural') return Promise.resolve(null);
    const cached = this.musicBuffers.get(path);
    if (cached) return Promise.resolve(cached);
    const existing = this.musicLoads.get(path);
    if (existing) return existing;

    const context = this.context;
    if (!context) return Promise.resolve(null);

    const load = fetch(path)
      .then((response) => {
        if (!response.ok) throw new Error(`Audio ${path}: ${response.status}`);
        return response.arrayBuffer();
      })
      .then((data) => context.decodeAudioData(data))
      .then((buffer) => {
        this.musicBuffers.set(path, buffer);
        this.musicLoads.delete(path);
        return buffer;
      })
      .catch(() => {
        this.musicLoads.delete(path);
        return null;
      });

    this.musicLoads.set(path, load);
    return load;
  }

  /** Starts the low procedural ambience used as the game's music bed. */
  startMusic(): void {
    if (!this.context || !this.musicBus || this.musicNodes.length > 0) return;
    const ctx = this.context;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 460;
    filter.Q.value = 0.8;
    filter.connect(this.musicBus);
    this.musicFilter = filter;

    for (const [frequency, detune] of [
      [55, 0],
      [82.5, 5],
      [110, -4],
    ] as const) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = detune;
      gain.gain.value = 0.07;
      oscillator.connect(gain);
      gain.connect(filter);
      oscillator.start();
      this.musicNodes.push(oscillator);
    }
    this.musicTimer = 1.5;
  }

  stopMusic(): void {
    this.pendingMusic = null;
    this.musicRequest += 1;
    this.currentMusic = null;
    this.fadeOutMusic(0.25);
    this.stopStinger(0.15);

    for (const oscillator of this.musicNodes) {
      try {
        oscillator.stop();
        oscillator.disconnect();
      } catch {
        // Already stopped.
      }
    }
    this.musicNodes = [];
    this.musicFilter?.disconnect();
    this.musicFilter = null;
  }

  /** Sparse atmospheric notes layered over the drone. */
  updateMusic(dt: number): void {
    if (
      this.musicSource ||
      this.currentMusic ||
      this.pendingMusic ||
      !this.context ||
      !this.musicBus ||
      this.muted ||
      this.musicVolume <= 0 ||
      this.musicNodes.length === 0
    ) {
      return;
    }

    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 2.6 + Math.random() * 2.2;

    const notes = [220, 246.94, 293.66, 329.63, 392];
    const frequency = notes[Math.floor(Math.random() * notes.length)] ?? 220;
    this.tone(frequency, frequency * 1.01, 2.1, 'sine', 0.024, 0, 0, this.musicBus);
  }

  /** Stops all scheduled audio when the game or platform pauses. */
  suspend(): void {
    if (this.context && this.context.state === 'running') {
      void this.context.suspend();
    }
  }

  resume(): void {
    if (this.context && this.context.state === 'suspended') {
      void this.context.resume();
    }
  }

  setListener(x: number, y: number): void {
    this.listenerX = x;
    this.listenerY = y;
  }

  handle(events: readonly GameEvent[]): void {
    if (!this.context || !this.master || this.muted || events.length === 0) return;

    const now = this.context.currentTime;
    let played = 0;

    for (const event of events) {
      if (played >= BUDGET_PER_BATCH) break;

      const gate = GATES[event.type] ?? 0.04;
      const last = this.lastPlayed.get(event.type) ?? -Infinity;
      if (now - last < gate) continue;

      this.lastPlayed.set(event.type, now);
      played += 1;
      this.play(event, now);
    }
  }

  dispose(): void {
    this.stopMusic();
    this.musicBuffers.clear();
    this.musicLoads.clear();
    if (this.context) {
      void this.context.close();
    }
    this.context = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.musicFilter = null;
    this.noiseBuffer = null;
  }

  private play(event: GameEvent, now: number): void {
    const pan = this.panFor(event.x, event.y);
    const gain = this.attenuation(event.x, event.y);

    switch (event.type) {
      case 'shoot':
        this.playShoot(event.variant, pan, gain);
        break;
      case 'enemyShoot':
        this.tone(300, 170, 0.1, 'triangle', 0.045 * gain, pan);
        this.noise(0.04, 0.025 * gain, 900, 'lowpass', pan);
        break;
      case 'enemyNew':
        this.tone(330, 440, 0.16, 'triangle', 0.06 * gain, pan);
        this.tone(440, 660, 0.18, 'triangle', 0.05 * gain, pan, 0.1);
        break;
      case 'hit':
        this.tone(240, 150, 0.045, 'triangle', 0.045 * gain, pan);
        this.noise(0.03, 0.035 * gain, 2600, 'highpass', pan);
        break;
      case 'wall':
        this.noise(0.045, 0.045 * gain, 1200, 'lowpass', pan);
        break;
      case 'kill':
        this.noise(0.16, 0.09 * gain, 520, 'lowpass', pan);
        this.tone(90, 42, 0.18, 'sine', 0.09 * gain, pan);
        break;
      case 'pickup':
        this.tone(780, 1080, 0.07, 'sine', 0.065 * gain, pan);
        break;
      case 'heal':
        this.tone(420, 640, 0.14, 'sine', 0.08 * gain, pan);
        this.tone(640, 900, 0.16, 'sine', 0.07 * gain, pan, 0.08);
        break;
      case 'hurt':
        this.tone(180, 66, 0.24, 'sawtooth', 0.13 * gain, pan);
        this.noise(0.12, 0.1 * gain, 700, 'lowpass', pan);
        break;
      case 'edgeWarning':
        this.tone(240, 180, 0.18, 'square', 0.1, pan);
        this.tone(240, 180, 0.18, 'square', 0.08, pan, 0.22);
        this.noise(0.2, 0.045 * gain, 900, 'bandpass', pan);
        break;
      case 'levelup':
        this.arpeggio([523.25, 659.25, 783.99, 1046.5], 0.075, 0.16, 'triangle', 0.08, now);
        break;
      case 'gameover':
        this.arpeggio([392, 329.63, 261.63, 196], 0.18, 0.32, 'sawtooth', 0.09, now);
        break;
      case 'explosion':
        this.noise(0.32, 0.22 * gain, 520, 'lowpass', pan);
        this.tone(92, 30, 0.34, 'sawtooth', 0.13 * gain, pan);
        break;
      case 'bossSpawn':
        this.tone(58, 44, 0.7, 'sawtooth', 0.13 * gain, pan);
        this.noise(0.5, 0.08 * gain, 420, 'lowpass', pan);
        break;
      case 'bossAggro':
        this.tone(82, 52, 0.45, 'sawtooth', 0.14 * gain, pan);
        this.tone(123, 70, 0.4, 'square', 0.06 * gain, pan, 0.08);
        break;
      case 'bossEnrage':
        this.tone(120, 240, 0.3, 'sawtooth', 0.11 * gain, pan);
        this.tone(180, 360, 0.3, 'square', 0.07 * gain, pan, 0.12);
        break;
      case 'bossTelegraph':
        this.tone(880, 1180, 0.09, 'square', 0.055 * gain, pan);
        this.tone(880, 1180, 0.09, 'square', 0.045 * gain, pan, 0.14);
        break;
      case 'bossSlam':
        this.noise(0.4, 0.2 * gain, 360, 'lowpass', pan);
        this.tone(70, 26, 0.42, 'sawtooth', 0.15 * gain, pan);
        break;
      case 'bossBlink':
        this.tone(620, 1320, 0.14, 'sine', 0.07 * gain, pan);
        break;
      case 'bossVolley':
        this.tone(260, 150, 0.14, 'square', 0.06 * gain, pan);
        this.noise(0.1, 0.04 * gain, 1400, 'highpass', pan);
        break;
      case 'bossSummon':
        this.arpeggio([196, 233.08, 293.66], 0.08, 0.22, 'triangle', 0.06, now);
        break;
      case 'bossZones':
        this.tone(220, 140, 0.25, 'sine', 0.06 * gain, pan);
        this.noise(0.18, 0.045 * gain, 700, 'lowpass', pan);
        break;
      case 'bossReward':
        this.arpeggio([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.11, 0.3, 'triangle', 0.1, now);
        break;
      case 'endgameUnlocked':
        this.arpeggio([392, 523.25, 659.25, 783.99], 0.12, 0.28, 'triangle', 0.09, now);
        break;
      case 'taskStarted':
        this.tone(440, 660, 0.18, 'triangle', 0.06 * gain, pan);
        break;
      case 'taskCompleted':
        this.arpeggio([523.25, 783.99, 1046.5], 0.1, 0.24, 'triangle', 0.09, now);
        break;
      case 'revive':
        this.tone(110, 440, 0.5, 'sawtooth', 0.14 * gain, pan);
        this.tone(220, 880, 0.5, 'triangle', 0.08 * gain, pan, 0.08);
        break;
      case 'victory':
        this.arpeggio([523.25, 659.25, 783.99, 1046.5, 1318.5, 1568], 0.12, 0.4, 'triangle', 0.11, now);
        break;
      case 'weatherChange':
        this.tone(180, 120, 0.5, 'sine', 0.04, pan);
        break;
      case 'dayPhase':
        this.tone(140, 180, 0.4, 'sine', 0.035, pan);
        break;
      case 'biomeChange':
        this.tone(260, 320, 0.3, 'triangle', 0.04, pan);
        break;
      case 'metroWarning':
        this.tone(220, 110, 0.65, 'sawtooth', 0.09, pan);
        this.tone(330, 165, 0.5, 'square', 0.05, pan, 0.2);
        this.noise(0.4, 0.05 * gain, 600, 'lowpass', pan);
        break;
      case 'auraGained':
        this.arpeggio([392, 523.25, 659.25, 783.99], 0.1, 0.3, 'triangle', 0.07, now);
        break;
      case 'biomeEvent':
        this.tone(160, 220, 0.5, 'sine', 0.05, pan);
        this.noise(0.3, 0.04 * gain, 900, 'bandpass', pan);
        break;
    }
  }

  private playShoot(variant: string | undefined, pan: number, gain: number): void {
    switch (variant) {
      case 'shotgun':
        this.noise(0.16, 0.18 * gain, 1600, 'lowpass', pan);
        this.tone(130, 52, 0.17, 'sawtooth', 0.09 * gain, pan);
        break;
      case 'rifle':
        this.tone(720, 260, 0.05, 'square', 0.07 * gain, pan);
        this.noise(0.035, 0.05 * gain, 2200, 'highpass', pan);
        break;
      case 'smg':
        this.tone(520, 220, 0.04, 'square', 0.055 * gain, pan);
        this.noise(0.025, 0.035 * gain, 2600, 'highpass', pan);
        break;
      case 'laser':
        this.tone(880, 320, 0.3, 'sawtooth', 0.06 * gain, pan);
        this.tone(1320, 660, 0.24, 'sine', 0.04 * gain, pan, 0.03);
        break;
      case 'grenade':
        this.tone(180, 90, 0.12, 'square', 0.08 * gain, pan);
        this.noise(0.08, 0.06 * gain, 900, 'lowpass', pan);
        break;
      case 'rocket':
        this.noise(0.2, 0.12 * gain, 700, 'lowpass', pan);
        this.tone(140, 60, 0.2, 'sawtooth', 0.08 * gain, pan);
        break;
      case 'flamer':
        this.noise(0.12, 0.055 * gain, 1100, 'bandpass', pan);
        break;
      default:
        this.tone(360, 130, 0.075, 'square', 0.09 * gain, pan);
        this.noise(0.04, 0.05 * gain, 1400, 'highpass', pan);
        break;
    }
  }

  private tone(
    from: number,
    to: number,
    duration: number,
    wave: Wave,
    gain: number,
    pan: number,
    delay = 0,
    bus: GainNode | null = null,
  ): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;

    const start = ctx.currentTime + delay;
    const end = start + Math.max(0.02, duration);
    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();

    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(Math.max(1, from), start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), end);

    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.linearRampToValueAtTime(Math.max(0.0002, gain), start + 0.006);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);

    this.connect(oscillator, envelope, pan, bus);
    oscillator.start(start);
    oscillator.stop(end + 0.02);
  }

  private noise(
    duration: number,
    gain: number,
    cutoff: number,
    filterType: BiquadFilterType,
    pan: number,
  ): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master || !this.noiseBuffer) return;

    const start = ctx.currentTime;
    const end = start + Math.max(0.02, duration);
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const envelope = ctx.createGain();

    source.buffer = this.noiseBuffer;
    filter.type = filterType;
    filter.frequency.value = cutoff;
    filter.Q.value = 0.7;

    envelope.gain.setValueAtTime(Math.max(0.0002, gain), start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);

    source.connect(filter);
    filter.connect(envelope);
    this.connect(envelope, null, pan);
    source.start(start);
    source.stop(end + 0.02);
  }

  private arpeggio(
    notes: readonly number[],
    step: number,
    duration: number,
    wave: Wave,
    gain: number,
    now: number,
  ): void {
    notes.forEach((frequency, index) => {
      const delay = Math.max(0, now - this.context!.currentTime) + index * step;
      this.tone(frequency, frequency * 1.01, duration, wave, gain, 0, delay);
    });
  }

  private connect(
    source: AudioNode,
    envelope: GainNode | null,
    pan: number,
    bus: GainNode | null = null,
  ): void {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master) return;

    const target = envelope ?? source;
    const destination = bus ?? this.sfxBus ?? master;
    if (envelope) source.connect(envelope);

    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      target.connect(panner);
      panner.connect(destination);
    } else {
      target.connect(destination);
    }
  }

  private panFor(x: number | undefined, y: number | undefined): number {
    if (x === undefined || y === undefined) return 0;
    return Math.max(-0.8, Math.min(0.8, (x - this.listenerX) / 700));
  }

  private attenuation(x: number | undefined, y: number | undefined): number {
    if (x === undefined || y === undefined) return 1;
    const dx = x - this.listenerX;
    const dy = y - this.listenerY;
    return 1 / (1 + Math.hypot(dx, dy) / 650);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }
}
