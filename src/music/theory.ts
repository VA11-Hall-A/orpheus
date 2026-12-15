import {
  Accidental,
  JianpuPitch,
  PitchGrade,
  PPQ,
  ScaleDegree,
  ScaleMode,
  TimeSignature,
  VoicePreset,
} from './types';

export const MAJOR_DEGREE_SEMITONES: Record<ScaleDegree, number> = {
  1: 0,
  2: 2,
  3: 4,
  4: 5,
  5: 7,
  6: 9,
  7: 11,
};

const SHARP_SPELLING: Array<{ degree: ScaleDegree; accidental: Accidental }> = [
  { degree: 1, accidental: '' },
  { degree: 1, accidental: '#' },
  { degree: 2, accidental: '' },
  { degree: 2, accidental: '#' },
  { degree: 3, accidental: '' },
  { degree: 4, accidental: '' },
  { degree: 4, accidental: '#' },
  { degree: 5, accidental: '' },
  { degree: 5, accidental: '#' },
  { degree: 6, accidental: '' },
  { degree: 6, accidental: '#' },
  { degree: 7, accidental: '' },
];

const FLAT_SPELLING: Array<{ degree: ScaleDegree; accidental: Accidental }> = [
  { degree: 1, accidental: '' },
  { degree: 2, accidental: 'b' },
  { degree: 2, accidental: '' },
  { degree: 3, accidental: 'b' },
  { degree: 3, accidental: '' },
  { degree: 4, accidental: '' },
  { degree: 5, accidental: 'b' },
  { degree: 5, accidental: '' },
  { degree: 6, accidental: 'b' },
  { degree: 6, accidental: '' },
  { degree: 7, accidental: 'b' },
  { degree: 7, accidental: '' },
];

export function jianpuToSemitoneOffset(
  degree: ScaleDegree,
  accidental: Accidental,
  octave: number,
): number {
  const base = MAJOR_DEGREE_SEMITONES[degree];
  const accShift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return octave * 12 + base + accShift;
}

export function semitoneOffsetToJianpu(
  semitoneOffset: number,
  preferFlat = false,
): JianpuPitch {
  const octave = Math.floor(semitoneOffset / 12);
  const semitoneInOctave = ((semitoneOffset % 12) + 12) % 12;
  const table = preferFlat ? FLAT_SPELLING : SHARP_SPELLING;
  const spelled = table[semitoneInOctave];
  return {
    degree: spelled.degree,
    accidental: spelled.accidental,
    octave,
    semitoneOffset,
  };
}

export function formatJianpuPlain(pitch: JianpuPitch): string {
  const acc = pitch.accidental === '#' ? '♯' : pitch.accidental === 'b' ? '♭' : '';
  const highDots = pitch.octave > 0 ? '·'.repeat(pitch.octave) : '';
  const lowDots = pitch.octave < 0 ? '‚'.repeat(-pitch.octave) : '';
  return `${acc}${pitch.degree}${highDots}${lowDots}`;
}

export function formatJianpuCanvasLabel(pitch: JianpuPitch): string {
  const acc = pitch.accidental === '#' ? '♯' : pitch.accidental === 'b' ? '♭' : '';
  if (pitch.octave > 0) {
    return `${acc}${pitch.degree}${'\u0307'.repeat(pitch.octave)}`;
  }
  if (pitch.octave < 0) {
    return `${acc}${pitch.degree}${'\u0323'.repeat(-pitch.octave)}`;
  }
  return `${acc}${pitch.degree}`;
}

export function offsetToMidi(semitoneOffset: number, tonicMidi: number): number {
  return tonicMidi + semitoneOffset;
}

export function midiToFreq(midi: number, a4Hz = 440): number {
  return a4Hz * Math.pow(2, (midi - 69) / 12);
}

export function freqToMidi(freq: number, a4Hz = 440): number {
  return 69 + 12 * Math.log2(freq / a4Hz);
}

const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
const KEY_DISPLAY_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const pc = ((rounded % 12) + 12) % 12;
  const oct = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[pc]}${oct}`;
}

export function midiToKeyDisplay(midi: number): string {
  const rounded = Math.round(midi);
  const pc = ((rounded % 12) + 12) % 12;
  const oct = Math.floor(rounded / 12) - 1;
  return `${KEY_DISPLAY_NAMES[pc]}${oct}`;
}

export function midiToKeyLetter(midi: number): string {
  const rounded = Math.round(midi);
  const pc = ((rounded % 12) + 12) % 12;
  return KEY_DISPLAY_NAMES[pc];
}

export function computeCentsDiff(
  detectedMidi: number,
  targetMidi: number,
  octaveInvariant: boolean,
): { cents: number; octaveShift: number } {
  const rawCents = (detectedMidi - targetMidi) * 100;
  if (!octaveInvariant) {
    return { cents: rawCents, octaveShift: 0 };
  }
  const octaveShift = Math.round((detectedMidi - targetMidi) / 12);
  const foldedCents = rawCents - octaveShift * 1200;
  return { cents: foldedCents, octaveShift };
}

export const PERFECT_CENTS_THRESHOLD = 35;
export const CLOSE_CENTS_THRESHOLD = 60;

export function gradeCents(absCents: number): Exclude<PitchGrade, 'unpitched'> {
  if (absCents <= PERFECT_CENTS_THRESHOLD) return 'perfect';
  if (absCents <= CLOSE_CENTS_THRESHOLD) return 'close';
  return 'off';
}

export interface TimeSignatureInfo {
  beatsPerMeasure: number;
  beatUnitTicks: number;
  ticksPerMeasure: number;
  tempoLabel: string;
}

export function getTimeSignatureInfo(ts: TimeSignature): TimeSignatureInfo {
  switch (ts) {
    case '2/4':
      return {
        beatsPerMeasure: 2,
        beatUnitTicks: PPQ,
        ticksPerMeasure: 2 * PPQ,
        tempoLabel: '♩',
      };
    case '3/4':
      return {
        beatsPerMeasure: 3,
        beatUnitTicks: PPQ,
        ticksPerMeasure: 3 * PPQ,
        tempoLabel: '♩',
      };
    case '4/4':
      return {
        beatsPerMeasure: 4,
        beatUnitTicks: PPQ,
        ticksPerMeasure: 4 * PPQ,
        tempoLabel: '♩',
      };
    case '6/8':
      return {
        beatsPerMeasure: 6,
        beatUnitTicks: PPQ / 2,
        ticksPerMeasure: 6 * (PPQ / 2),
        tempoLabel: '♪',
      };
  }
}

export const VOICE_PRESETS: VoicePreset[] = [
  { id: 'soprano', label: '女高 / 高音 (1 = C4)', tonicMidi: 60, keyLabel: '1 = C4' },
  { id: 'mezzo_tenor', label: '女中 / 男高 (1 = G3)', tonicMidi: 55, keyLabel: '1 = G3' },
  { id: 'baritone', label: '男中音 (1 = D3)', tonicMidi: 50, keyLabel: '1 = D3' },
  { id: 'bass', label: '男低音 (1 = B♭2)', tonicMidi: 46, keyLabel: '1 = B♭2' },
];

export const KEY_OPTIONS = KEY_DISPLAY_NAMES.map((name, pc) => ({
  pitchClass: pc,
  label: `1 = ${name}`,
  shortName: name,
}));

export const MODE_LABELS: Record<ScaleMode, string> = {
  major: '自然大调 (1为主音)',
  pentatonic: '中国五声音阶 (1 2 3 5 6)',
  minor_la: '自然小调 (6为主音)',
  harmonic_minor_la: '和声小调 (6为主音含♯5)',
};
