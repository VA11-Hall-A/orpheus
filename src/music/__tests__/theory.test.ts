import { describe, expect, it } from 'vitest';
import {
  computeCentsDiff,
  freqToMidi,
  gradeCents,
  jianpuToSemitoneOffset,
  midiToFreq,
  midiToNoteName,
  semitoneOffsetToJianpu,
} from '../theory';

describe('theory conversions', () => {
  it('round-trips jianpu pitches and semitone offsets across octaves', () => {
    for (let offset = -24; offset <= 24; offset += 1) {
      const jp = semitoneOffsetToJianpu(offset);
      const back = jianpuToSemitoneOffset(jp.degree, jp.accidental, jp.octave);
      expect(back).toBe(offset);
    }
  });

  it('handles negative octaves accurately with floor division', () => {
    const low5 = semitoneOffsetToJianpu(-5);
    expect(low5.degree).toBe(5);
    expect(low5.accidental).toBe('');
    expect(low5.octave).toBe(-1);

    const low7 = semitoneOffsetToJianpu(-1);
    expect(low7.degree).toBe(7);
    expect(low7.accidental).toBe('');
    expect(low7.octave).toBe(-1);
  });

  it('converts MIDI to frequency and back accurately', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 5);
    expect(midiToFreq(60)).toBeCloseTo(261.625565, 4);
    expect(freqToMidi(440)).toBeCloseTo(69, 5);
    expect(freqToMidi(midiToFreq(53.35))).toBeCloseTo(53.35, 5);
    expect(midiToNoteName(60)).toBe('C4');
    expect(midiToNoteName(55)).toBe('G3');
  });

  it('computes cents diff in strict and octave-invariant modes', () => {
    const strict = computeCentsDiff(60.25, 60, false);
    expect(strict.cents).toBeCloseTo(25, 5);
    expect(strict.octaveShift).toBe(0);

    const strictOctaveOff = computeCentsDiff(72.15, 60, false);
    expect(strictOctaveOff.cents).toBeCloseTo(1215, 5);

    const folded = computeCentsDiff(72.15, 60, true);
    expect(folded.cents).toBeCloseTo(15, 5);
    expect(folded.octaveShift).toBe(1);

    const foldedDown = computeCentsDiff(47.85, 60, true);
    expect(foldedDown.cents).toBeCloseTo(-15, 5);
    expect(foldedDown.octaveShift).toBe(-1);
  });

  it('grades cents thresholds consistently', () => {
    expect(gradeCents(0)).toBe('perfect');
    expect(gradeCents(25)).toBe('perfect');
    expect(gradeCents(25.1)).toBe('close');
    expect(gradeCents(50)).toBe('close');
    expect(gradeCents(50.1)).toBe('off');
  });
});
