import { PPQ, ReferenceMode, Score, TransportMode, TransportSnapshot } from '../music/types';
import { midiToFreq, offsetToMidi } from '../music/theory';
import { StudioSynth } from './synth';

export interface SchedulerOptions {
  score: Score;
  mode: Exclude<TransportMode, 'idle'>;
  tonicMidi: number;
  bpm: number;
  speedMultiplier: number;
  startMeasure: number;
  endMeasure: number;
  loopEnabled: boolean;
  countInEnabled: boolean;
  referenceMode: ReferenceMode;
  metronomeEnabled: boolean;
  pianoGuideEnabled: boolean;
  pianoGuideVolume: number;
  a4Hz?: number;
  onPassComplete?: (passNumber: number) => void;
  onFinish?: () => void;
}

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.14;

export class TransportScheduler {
  private synth: StudioSynth;
  private timerId: number | null = null;
  private options: SchedulerOptions | null = null;

  private isRunning = false;
  private passNumber = 0;

  // Timing anchors for the current pass
  private countinStartTime = 0;
  private playStartTime = 0;
  private countinBeats = 0;
  private beatDurSec = 0.5;
  private ticksPerSec = 24;
  private rangeStartTick = 0;
  private rangeEndTick = 0;
  private rangeDurationSec = 0;

  // Cursors for lookahead scheduling
  private nextBeatIndex = 0;
  private nextSegmentIndex = 0;
  private passCompleteTriggered = false;

  constructor(synth: StudioSynth) {
    this.synth = synth;
  }

  public async start(options: SchedulerOptions): Promise<void> {
    this.stop(false);
    await this.synth.ensureResumed();
    this.options = { ...options };
    this.isRunning = true;
    this.passNumber = 0;
    this.beginPass(true);
    this.timerId = window.setInterval(() => this.tick(), LOOKAHEAD_MS);
  }

  public updateLiveOptions(patch: Partial<SchedulerOptions>): void {
    if (!this.options) return;
    this.options = { ...this.options, ...patch };
  }

  public async restartFromMeasure(newStartMeasure: number): Promise<void> {
    if (!this.options || !this.isRunning) return;
    const clampedStart = Math.max(0, Math.min(newStartMeasure, this.options.score.measures.length - 1));
    const clampedEnd = Math.max(clampedStart, this.options.endMeasure);
    this.synth.stopAll();
    this.options = {
      ...this.options,
      startMeasure: clampedStart,
      endMeasure: clampedEnd,
    };
    this.beginPass(true);
  }

  public stop(notify = false): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.isRunning = false;
    this.synth.stopAll();
    const onFinish = this.options?.onFinish;
    this.options = null;
    if (notify && onFinish) {
      onFinish();
    }
  }

  private beginPass(includeReference: boolean): void {
    if (!this.options) return;
    const { score, bpm, speedMultiplier, startMeasure, endMeasure, countInEnabled, referenceMode, mode } =
      this.options;
    const a4Hz = this.options.a4Hz ?? 440;
    const effectiveBpm = Math.max(30, bpm * speedMultiplier);

    // For 6/8 we display ♪ = BPM (beatUnitTicks = 6), for 2/4, 3/4, 4/4 we display ♩ = BPM (beatUnitTicks = 12)
    this.beatDurSec = 60 / effectiveBpm;
    this.ticksPerSec = score.beatUnitTicks / this.beatDurSec;

    this.rangeStartTick = startMeasure * score.ticksPerMeasure;
    this.rangeEndTick = (endMeasure + 1) * score.ticksPerMeasure;
    this.rangeDurationSec = (this.rangeEndTick - this.rangeStartTick) / this.ticksPerSec;

    const now = this.synth.context.currentTime + 0.04;

    let refDur = 0;
    if (includeReference && mode === 'sing' && referenceMode !== 'off') {
      const firstSeg = score.soundingSegments.find(
        (s) => s.endTickGlobal > this.rangeStartTick && s.startTickGlobal < this.rangeEndTick,
      );
      const firstNoteMidi = firstSeg
        ? offsetToMidi(firstSeg.pitch.semitoneOffset, this.options.tonicMidi)
        : null;

      refDur = this.synth.playReference({
        tonicMidi: this.options.tonicMidi,
        firstNoteMidi,
        mode: score.config.mode,
        referenceMode,
        startTime: now,
        a4Hz,
      });
    }

    this.countinStartTime = now + refDur;
    this.countinBeats = mode === 'sing' && countInEnabled ? score.beatsPerMeasure : 0;
    this.playStartTime = this.countinStartTime + this.countinBeats * this.beatDurSec;

    this.nextBeatIndex = -this.countinBeats;
    this.nextSegmentIndex = score.soundingSegments.findIndex(
      (s) => s.endTickGlobal > this.rangeStartTick,
    );
    if (this.nextSegmentIndex < 0) {
      this.nextSegmentIndex = score.soundingSegments.length;
    }
    this.passCompleteTriggered = false;
  }

  private tick(): void {
    if (!this.isRunning || !this.options) return;
    const opts = this.options;
    const ctxTime = this.synth.context.currentTime;
    const horizon = ctxTime + SCHEDULE_AHEAD_SEC;
    const a4Hz = opts.a4Hz ?? 440;

    // 1. Schedule count-in & measure beats
    const totalRangeBeats = (opts.endMeasure - opts.startMeasure + 1) * opts.score.beatsPerMeasure;
    while (this.nextBeatIndex < totalRangeBeats) {
      const beatTime = this.playStartTime + this.nextBeatIndex * this.beatDurSec;
      if (beatTime > horizon) break;

      if (this.nextBeatIndex < 0) {
        // Count-in click
        const countinIdx = this.nextBeatIndex + this.countinBeats;
        const kind = countinIdx === 0 ? 'countin' : 'beat';
        this.synth.playMetronomeClick(beatTime, kind, 0.72);
      } else if (opts.metronomeEnabled) {
        const beatInBar = this.nextBeatIndex % opts.score.beatsPerMeasure;
        let kind: 'downbeat' | 'subaccent' | 'beat' = 'beat';
        if (beatInBar === 0) {
          kind = 'downbeat';
        } else if (opts.score.config.timeSignature === '6/8' && beatInBar === 3) {
          kind = 'subaccent';
        } else if (opts.score.config.timeSignature === '4/4' && beatInBar === 2) {
          kind = 'subaccent';
        }
        this.synth.playMetronomeClick(beatTime, kind, 0.65);
      }

      this.nextBeatIndex += 1;
    }

    // 2. Schedule melody notes (for listen mode, or sing mode with piano guide enabled)
    const shouldPlayMelody = opts.mode === 'listen' || opts.pianoGuideEnabled;
    const melodyVolume = opts.mode === 'listen' ? 0.72 : opts.pianoGuideVolume;

    while (this.nextSegmentIndex < opts.score.soundingSegments.length) {
      const seg = opts.score.soundingSegments[this.nextSegmentIndex];
      if (seg.startTickGlobal >= this.rangeEndTick) break;

      const clampedStart = Math.max(seg.startTickGlobal, this.rangeStartTick);
      const clampedEnd = Math.min(seg.endTickGlobal, this.rangeEndTick);
      if (clampedEnd <= clampedStart) {
        this.nextSegmentIndex += 1;
        continue;
      }

      const noteTime = this.playStartTime + (clampedStart - this.rangeStartTick) / this.ticksPerSec;
      if (noteTime > horizon) break;

      if (shouldPlayMelody && melodyVolume > 0.01) {
        const noteDurSec = (clampedEnd - clampedStart) / this.ticksPerSec;
        const midi = offsetToMidi(seg.pitch.semitoneOffset, opts.tonicMidi);
        const freq = midiToFreq(midi, a4Hz);
        this.synth.playPianoNote(freq, noteTime, Math.max(0.08, noteDurSec * 0.92), melodyVolume);
      }

      this.nextSegmentIndex += 1;
    }

    // 3. Check end of range
    const passEndTime = this.playStartTime + this.rangeDurationSec;
    if (ctxTime >= passEndTime && !this.passCompleteTriggered) {
      this.passCompleteTriggered = true;
      this.passNumber += 1;
      opts.onPassComplete?.(this.passNumber);

      if (opts.loopEnabled) {
        this.beginPass(false);
      } else {
        this.stop(true);
      }
    }
  }

  public getSnapshot(): TransportSnapshot {
    if (!this.isRunning || !this.options) {
      return {
        mode: 'idle',
        phase: 'idle',
        currentTick: 0,
        currentMeasure: this.options?.startMeasure ?? 0,
        beatInMeasure: 0,
        countinRemaining: 0,
        activeEventId: null,
        activeSegmentId: null,
        singElapsedSec: 0,
        isLoopPass: this.passNumber,
      };
    }

    const now = this.synth.context.currentTime;
    const { score, mode, startMeasure, endMeasure } = this.options;

    if (now < this.countinStartTime) {
      return {
        mode,
        phase: 'reference',
        currentTick: this.rangeStartTick,
        currentMeasure: startMeasure,
        beatInMeasure: 0,
        countinRemaining: this.countinBeats,
        activeEventId: null,
        activeSegmentId: null,
        singElapsedSec: 0,
        isLoopPass: this.passNumber,
      };
    }

    if (now < this.playStartTime) {
      const elapsedCountin = now - this.countinStartTime;
      const beatIdx = Math.floor(elapsedCountin / this.beatDurSec);
      const remaining = Math.max(1, this.countinBeats - beatIdx);
      return {
        mode,
        phase: 'countin',
        currentTick: this.rangeStartTick,
        currentMeasure: startMeasure,
        beatInMeasure: beatIdx,
        countinRemaining: remaining,
        activeEventId: null,
        activeSegmentId: null,
        singElapsedSec: 0,
        isLoopPass: this.passNumber,
      };
    }

    const elapsedPlay = Math.max(0, now - this.playStartTime);
    const rawTick = this.rangeStartTick + elapsedPlay * this.ticksPerSec;
    const clampedTick = Math.min(rawTick, this.rangeEndTick - 0.0001);
    const currentMeasure = Math.max(
      startMeasure,
      Math.min(endMeasure, Math.floor(clampedTick / score.ticksPerMeasure)),
    );
    const tickInMeasure = clampedTick - currentMeasure * score.ticksPerMeasure;
    const beatInMeasure = Math.floor(tickInMeasure / score.beatUnitTicks);

    const activeEvent = score.events.find(
      (ev) => clampedTick >= ev.startTickGlobal && clampedTick < ev.startTickGlobal + ev.durationTicks,
    );
    const activeSeg = score.soundingSegments.find(
      (seg) => clampedTick >= seg.startTickGlobal && clampedTick < seg.endTickGlobal,
    );

    return {
      mode,
      phase: 'playing',
      currentTick: clampedTick,
      currentMeasure,
      beatInMeasure,
      countinRemaining: 0,
      activeEventId: activeEvent?.id ?? null,
      activeSegmentId: activeSeg?.id ?? null,
      singElapsedSec: elapsedPlay,
      isLoopPass: this.passNumber,
    };
  }

  public getTicksPerSecond(): number {
    return this.ticksPerSec || PPQ * (80 / 60);
  }
}
