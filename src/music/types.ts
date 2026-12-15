export const PPQ = 12;

export type ScaleMode = 'major' | 'pentatonic' | 'minor_la' | 'harmonic_minor_la';

export type TimeSignature = '2/4' | '3/4' | '4/4' | '6/8';

export type DifficultyLevel = 1 | 2 | 3 | 4 | 5;

export type MeasureCount = 4 | 8 | 12 | 16;

export type Accidental = '' | '#' | 'b';

export type ScaleDegree = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface JianpuPitch {
  degree: ScaleDegree;
  accidental: Accidental;
  /** Octave relative to middle tonic 1 (0 = middle, -1 = one octave below, +1 = one octave above). */
  octave: number;
  /** Semitone offset relative to middle tonic 1 (where 1 = 0). */
  semitoneOffset: number;
}

export interface ScoreEvent {
  id: string;
  measureIndex: number;
  startTickInMeasure: number;
  startTickGlobal: number;
  durationTicks: number;
  isRest: boolean;
  pitch?: JianpuPitch;
  tieFromPrev?: boolean;
  tieToNext?: boolean;
  tripletGroupId?: string;
}

export interface SoundingSegment {
  id: string;
  eventIds: string[];
  measureIndex: number;
  startTickGlobal: number;
  endTickGlobal: number;
  durationTicks: number;
  pitch: JianpuPitch;
}

export interface ScoreMeasure {
  index: number;
  startTickGlobal: number;
  events: ScoreEvent[];
}

export interface GeneratorConfig {
  pitchDifficulty: DifficultyLevel;
  rhythmDifficulty: DifficultyLevel;
  mode: ScaleMode;
  timeSignature: TimeSignature;
  measureCount: MeasureCount;
  seed: string;
}

export interface Score {
  seed: string;
  config: GeneratorConfig;
  measures: ScoreMeasure[];
  events: ScoreEvent[];
  soundingSegments: SoundingSegment[];
  totalTicks: number;
  ticksPerMeasure: number;
  beatsPerMeasure: number;
  beatUnitTicks: number;
}

export type PitchGrade = 'perfect' | 'close' | 'off' | 'unpitched';

export interface PitchSample {
  timeSec: number;
  tick: number;
  frequency: number | null;
  clarity: number;
  rms: number;
  detectedMidi: number | null;
  targetEventId: string | null;
  targetSegmentId: string | null;
  targetMidi: number | null;
  centsDiff: number | null;
  octaveShift: number;
  grade: PitchGrade;
  inAttackGrace: boolean;
}

export interface MeasureAccuracy {
  measureIndex: number;
  totalGraded: number;
  perfectCount: number;
  closeCount: number;
  offCount: number;
  accuracyPercent: number | null;
  meanAbsCents: number | null;
}

export interface VoicePreset {
  id: string;
  label: string;
  tonicMidi: number;
  keyLabel: string;
}

export type ReferenceMode = 'off' | 'tonic' | 'cadence' | 'tonic_and_start';

export type TransportMode = 'idle' | 'listen' | 'sing';

export type TransportPhase = 'idle' | 'reference' | 'countin' | 'playing';

export interface TransportSnapshot {
  mode: TransportMode;
  phase: TransportPhase;
  currentTick: number;
  currentMeasure: number;
  beatInMeasure: number;
  countinRemaining: number;
  activeEventId: string | null;
  activeSegmentId: string | null;
  singElapsedSec: number;
  isLoopPass: number;
}

export interface MicSettings {
  rmsThreshold: number;
  clarityThreshold: number;
  latencyMs: number;
  echoCancellation: boolean;
}
