import { PitchDetector } from 'pitchy';
import { MeasureAccuracy, PitchSample, Score } from '../music/types';
import { computeCentsDiff, freqToMidi, gradeCents, offsetToMidi } from '../music/theory';

export function computeRms(buffer: Float32Array): number {
  if (buffer.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    const v = buffer[i];
    sum += v * v;
  }
  return Math.sqrt(sum / buffer.length);
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface EvaluatePitchParams {
  timeSec: number;
  detectedMidi: number | null;
  frequency: number | null;
  clarity: number;
  rms: number;
  rawTick: number;
  ticksPerSecond: number;
  latencyMs: number;
  score: Score;
  tonicMidi: number;
  octaveInvariant: boolean;
  attackGraceMs?: number;
}

export function evaluatePitchAtTick(params: EvaluatePitchParams): PitchSample {
  const {
    timeSec,
    detectedMidi,
    frequency,
    clarity,
    rms,
    rawTick,
    ticksPerSecond,
    latencyMs,
    score,
    tonicMidi,
    octaveInvariant,
    attackGraceMs = 60,
  } = params;

  const latencyTicks = (latencyMs / 1000) * ticksPerSecond;
  const compensatedTick = Math.max(0, rawTick - latencyTicks);

  const event = score.events.find(
    (ev) => compensatedTick >= ev.startTickGlobal && compensatedTick < ev.startTickGlobal + ev.durationTicks,
  );
  const seg = score.soundingSegments.find(
    (s) => compensatedTick >= s.startTickGlobal && compensatedTick < s.endTickGlobal,
  );

  if (!seg || !event || event.isRest) {
    return {
      timeSec,
      tick: compensatedTick,
      frequency,
      clarity,
      rms,
      detectedMidi,
      targetEventId: event?.id ?? null,
      targetSegmentId: null,
      targetMidi: null,
      centsDiff: null,
      octaveShift: 0,
      grade: 'unpitched',
      inAttackGrace: false,
    };
  }

  const targetMidi = offsetToMidi(seg.pitch.semitoneOffset, tonicMidi);
  const elapsedInSegMs = ((compensatedTick - seg.startTickGlobal) / ticksPerSecond) * 1000;
  const inAttackGrace = elapsedInSegMs < attackGraceMs;

  if (detectedMidi === null || frequency === null) {
    return {
      timeSec,
      tick: compensatedTick,
      frequency: null,
      clarity,
      rms,
      detectedMidi: null,
      targetEventId: event.id,
      targetSegmentId: seg.id,
      targetMidi,
      centsDiff: null,
      octaveShift: 0,
      grade: 'unpitched',
      inAttackGrace,
    };
  }

  const { cents, octaveShift } = computeCentsDiff(detectedMidi, targetMidi, octaveInvariant);
  const grade = gradeCents(Math.abs(cents));

  return {
    timeSec,
    tick: compensatedTick,
    frequency,
    clarity,
    rms,
    detectedMidi,
    targetEventId: event.id,
    targetSegmentId: seg.id,
    targetMidi,
    centsDiff: cents,
    octaveShift,
    grade,
    inAttackGrace,
  };
}

export function computeMeasureAccuracies(
  samples: PitchSample[],
  score: Score,
): Record<number, MeasureAccuracy> {
  const result: Record<number, MeasureAccuracy> = {};
  for (const m of score.measures) {
    result[m.index] = {
      measureIndex: m.index,
      totalGraded: 0,
      perfectCount: 0,
      closeCount: 0,
      offCount: 0,
      accuracyPercent: null,
      meanAbsCents: null,
    };
  }

  const absCentsSum: Record<number, number> = {};
  for (const s of samples) {
    if (s.inAttackGrace || s.grade === 'unpitched' || s.centsDiff === null) continue;
    const mIdx = Math.floor(s.tick / score.ticksPerMeasure);
    const bucket = result[mIdx];
    if (!bucket) continue;
    bucket.totalGraded += 1;
    if (s.grade === 'perfect') bucket.perfectCount += 1;
    else if (s.grade === 'close') bucket.closeCount += 1;
    else bucket.offCount += 1;

    absCentsSum[mIdx] = (absCentsSum[mIdx] ?? 0) + Math.abs(s.centsDiff);
  }

  for (const m of score.measures) {
    const b = result[m.index];
    if (b.totalGraded > 0) {
      // Perfect = 1.0, Close = 0.55, Off = 0
      const weighted = b.perfectCount + b.closeCount * 0.55;
      b.accuracyPercent = Math.round((weighted / b.totalGraded) * 100);
      b.meanAbsCents = Math.round((absCentsSum[m.index] ?? 0) / b.totalGraded);
    }
  }

  return result;
}

export interface MicFrameResult {
  rms: number;
  frequency: number | null;
  clarity: number;
  detectedMidi: number | null;
}

const FFT_SIZE = 2048;

export class MicPitchTracker {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private stream: MediaStream | null = null;
  private detector = PitchDetector.forFloat32Array(FFT_SIZE);
  private buffer = new Float32Array(FFT_SIZE);
  private midiHistory: number[] = [];
  private activeEchoCancellation = false;

  public get isActive(): boolean {
    return this.stream !== null && this.analyser !== null;
  }

  public get echoCancellationEnabled(): boolean {
    return this.activeEchoCancellation;
  }

  public async start(echoCancellation: boolean): Promise<void> {
    if (this.isActive && this.activeEchoCancellation === echoCancellation) {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }
      return;
    }

    this.stop();

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前浏览器不支持麦克风采集（MediaDevices API 不可用）。');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation,
        noiseSuppression: echoCancellation,
        autoGainControl: false,
      },
    });

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    analyser.smoothingTimeConstant = 0;
    source.connect(analyser);

    this.stream = stream;
    this.audioCtx = ctx;
    this.source = source;
    this.analyser = analyser;
    this.midiHistory = [];
    this.activeEchoCancellation = echoCancellation;
  }

  public readFrame(params: {
    rmsThreshold: number;
    clarityThreshold: number;
    a4Hz?: number;
  }): MicFrameResult {
    if (!this.analyser || !this.audioCtx) {
      return { rms: 0, frequency: null, clarity: 0, detectedMidi: null };
    }

    this.analyser.getFloatTimeDomainData(this.buffer);
    const rms = computeRms(this.buffer);

    if (rms < params.rmsThreshold) {
      this.midiHistory = [];
      return { rms, frequency: null, clarity: 0, detectedMidi: null };
    }

    const [freq, clarity] = this.detector.findPitch(this.buffer, this.audioCtx.sampleRate);
    if (!Number.isFinite(freq) || clarity < params.clarityThreshold || freq < 65 || freq > 1100) {
      return { rms, frequency: null, clarity, detectedMidi: null };
    }

    const rawMidi = freqToMidi(freq, params.a4Hz ?? 440);
    this.midiHistory.push(rawMidi);
    if (this.midiHistory.length > 3) {
      this.midiHistory.shift();
    }

    const smoothedMidi = median(this.midiHistory);
    return {
      rms,
      frequency: freq,
      clarity,
      detectedMidi: smoothedMidi,
    };
  }

  public stop(): void {
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // Ignore
      }
      this.source = null;
    }
    if (this.analyser) {
      this.analyser = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.midiHistory = [];
  }
}
