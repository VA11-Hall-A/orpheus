import { ReferenceMode, ScaleMode } from '../music/types';
import { midiToFreq } from '../music/theory';

interface ActiveVoice {
  stopAt: (when: number) => void;
}

export class StudioSynth {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private activeVoices = new Set<ActiveVoice>();

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.85;
    this.masterGain.connect(ctx.destination);
  }

  public get context(): AudioContext {
    return this.ctx;
  }

  public async ensureResumed(): Promise<void> {
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  public playPianoNote(
    freq: number,
    startTime: number,
    durationSec: number,
    volume = 0.55,
  ): void {
    const safeStart = Math.max(this.ctx.currentTime, startTime);
    const dur = Math.max(0.08, durationSec);

    const noteGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5200, freq * 6.5), safeStart);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 2.2), safeStart + dur);

    // Envelope: 6ms soft attack -> decay -> gentle 65ms release
    const peak = Math.max(0.001, volume * 0.42);
    const sustain = Math.max(0.001, peak * 0.45);
    const releaseDur = 0.065;
    const stopTime = safeStart + dur + releaseDur;

    noteGain.gain.setValueAtTime(0.0001, safeStart);
    noteGain.gain.linearRampToValueAtTime(peak, safeStart + 0.006);
    noteGain.gain.exponentialRampToValueAtTime(sustain, safeStart + Math.min(dur, 0.25));
    noteGain.gain.setValueAtTime(sustain, safeStart + dur);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, stopTime);

    filter.connect(noteGain);
    noteGain.connect(this.masterGain);

    const partials: Array<{ ratio: number; type: OscillatorType; amp: number }> = [
      { ratio: 1, type: 'triangle', amp: 0.72 },
      { ratio: 2, type: 'sine', amp: 0.22 },
      { ratio: 3, type: 'sine', amp: 0.08 },
    ];

    const oscs: OscillatorNode[] = [];
    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      const partialGain = this.ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(freq * p.ratio, safeStart);
      partialGain.gain.value = p.amp;
      osc.connect(partialGain);
      partialGain.connect(filter);
      osc.start(safeStart);
      osc.stop(stopTime + 0.01);
      oscs.push(osc);
    }

    const voice: ActiveVoice = {
      stopAt: (when: number) => {
        try {
          const t = Math.max(this.ctx.currentTime, when);
          noteGain.gain.cancelScheduledValues(t);
          noteGain.gain.setValueAtTime(Math.max(0.0001, noteGain.gain.value), t);
          noteGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.015);
          for (const osc of oscs) {
            osc.stop(t + 0.02);
          }
        } catch {
          // Ignore already stopped oscillators
        }
      },
    };

    this.activeVoices.add(voice);
    oscs[0].onended = () => {
      this.activeVoices.delete(voice);
    };
  }

  public playMetronomeClick(
    startTime: number,
    kind: 'countin' | 'downbeat' | 'subaccent' | 'beat',
    volume = 0.55,
  ): void {
    const safeStart = Math.max(this.ctx.currentTime, startTime);
    const freqMap = {
      countin: 1320,
      downbeat: 1040,
      subaccent: 820,
      beat: 680,
    };
    const gainMap = {
      countin: 0.34,
      downbeat: 0.38,
      subaccent: 0.24,
      beat: 0.18,
    };

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqMap[kind], safeStart);
    osc.frequency.exponentialRampToValueAtTime(freqMap[kind] * 0.58, safeStart + 0.045);

    const peak = Math.max(0.001, gainMap[kind] * volume);
    g.gain.setValueAtTime(0.0001, safeStart);
    g.gain.linearRampToValueAtTime(peak, safeStart + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, safeStart + 0.055);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(safeStart);
    osc.stop(safeStart + 0.06);

    const voice: ActiveVoice = {
      stopAt: (when: number) => {
        try {
          osc.stop(Math.max(this.ctx.currentTime, when) + 0.005);
        } catch {
          // Ignore
        }
      },
    };
    this.activeVoices.add(voice);
    osc.onended = () => {
      this.activeVoices.delete(voice);
    };
  }

  /**
   * Schedules tonal pitch reference (tonic, cadence arpeggio, or tonic + starting note)
   * and returns the total duration in seconds before count-in begins.
   */
  public playReference(params: {
    tonicMidi: number;
    firstNoteMidi: number | null;
    mode: ScaleMode;
    referenceMode: ReferenceMode;
    startTime: number;
    a4Hz?: number;
  }): number {
    const { tonicMidi, firstNoteMidi, mode, referenceMode, startTime, a4Hz = 440 } = params;
    if (referenceMode === 'off') return 0;

    const isMinor = mode === 'minor_la' || mode === 'harmonic_minor_la';
    // In La-based minor, minor tonic sits on degree 6 (either tonicMidi - 3 or tonicMidi + 9)
    const tonalRootMidi = isMinor ? tonicMidi - 3 : tonicMidi;

    if (referenceMode === 'tonic') {
      this.playPianoNote(midiToFreq(tonalRootMidi, a4Hz), startTime, 0.78, 0.68);
      return 0.92;
    }

    if (referenceMode === 'tonic_and_start') {
      this.playPianoNote(midiToFreq(tonalRootMidi, a4Hz), startTime, 0.55, 0.62);
      if (firstNoteMidi !== null) {
        this.playPianoNote(midiToFreq(firstNoteMidi, a4Hz), startTime + 0.62, 0.72, 0.68);
        return 1.48;
      }
      return 0.75;
    }

    // 'cadence': 1 - 3 - 5 - 1 (major/pentatonic) or 6 - 1 - 3 - 6 (minor)
    const intervals = isMinor ? [0, 3, 7, 12] : [0, 4, 7, 12];
    const step = 0.22;
    intervals.forEach((iv, idx) => {
      const dur = idx === intervals.length - 1 ? 0.65 : 0.35;
      this.playPianoNote(midiToFreq(tonalRootMidi + iv, a4Hz), startTime + idx * step, dur, 0.58);
    });
    return intervals.length * step + 0.62;
  }

  public stopAll(): void {
    const now = this.ctx.currentTime;
    for (const v of this.activeVoices) {
      v.stopAt(now);
    }
    this.activeVoices.clear();
  }
}
