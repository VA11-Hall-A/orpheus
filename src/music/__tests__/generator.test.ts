import { describe, expect, it } from 'vitest';
import { generateScore } from '../generator';
import { DifficultyLevel, ScaleMode, TimeSignature } from '../types';

const TIME_SIGNATURES: TimeSignature[] = ['2/4', '3/4', '4/4', '6/8'];
const MODES: ScaleMode[] = ['major', 'pentatonic', 'minor_la', 'harmonic_minor_la'];
const LEVELS: DifficultyLevel[] = [1, 2, 3, 4, 5];

describe('generateScore', () => {
  it('generates rhythmically valid measures across all combinations of time signature, mode, and difficulty', () => {
    for (const ts of TIME_SIGNATURES) {
      for (const mode of MODES) {
        for (const pitchDiff of LEVELS) {
          for (const rhythmDiff of LEVELS) {
            const score = generateScore({
              pitchDifficulty: pitchDiff,
              rhythmDifficulty: rhythmDiff,
              mode,
              timeSignature: ts,
              measureCount: 8,
              seed: `MATRIX-${ts}-${mode}-${pitchDiff}-${rhythmDiff}`,
            });

            expect(score.measures).toHaveLength(8);
            expect(score.totalTicks).toBe(8 * score.ticksPerMeasure);

            for (const measure of score.measures) {
              const sum = measure.events.reduce((acc, ev) => acc + ev.durationTicks, 0);
              expect(sum).toBe(score.ticksPerMeasure);
              expect(measure.events.some((ev) => !ev.isRest)).toBe(true);
            }

            // Ensure ties never attach to rests and tied continuations share pitch
            for (let i = 0; i < score.events.length; i += 1) {
              const ev = score.events[i];
              if (ev.isRest) {
                expect(ev.tieFromPrev).toBeFalsy();
                expect(ev.tieToNext).toBeFalsy();
              }
              if (ev.tieFromPrev) {
                const prev = score.events[i - 1];
                expect(prev).toBeDefined();
                expect(prev.tieToNext).toBe(true);
                expect(ev.pitch?.semitoneOffset).toBe(prev.pitch?.semitoneOffset);
              }
            }
          }
        }
      }
    }
  });

  it('produces identical scores for identical seeds and configs', () => {
    const cfg = {
      pitchDifficulty: 3 as const,
      rhythmDifficulty: 4 as const,
      mode: 'major' as const,
      timeSignature: '4/4' as const,
      measureCount: 8 as const,
      seed: 'ORPH-REPEAT1',
    };
    const a = generateScore(cfg);
    const b = generateScore(cfg);
    expect(a).toEqual(b);
  });

  it('respects Lv.1 stepwise pitch limit and cadence tonic resolution', () => {
    for (const mode of MODES) {
      const score = generateScore({
        pitchDifficulty: 1,
        rhythmDifficulty: 1,
        mode,
        timeSignature: '4/4',
        measureCount: 8,
        seed: `LV1-${mode}`,
      });

      const sounding = score.soundingSegments;
      expect(sounding.length).toBeGreaterThan(0);

      for (let i = 1; i < sounding.length; i += 1) {
        const diff = Math.abs(
          sounding[i].pitch.semitoneOffset - sounding[i - 1].pitch.semitoneOffset,
        );
        expect(diff).toBeLessThanOrEqual(2);
      }

      const lastDegree = sounding[sounding.length - 1].pitch.degree;
      if (mode === 'minor_la' || mode === 'harmonic_minor_la') {
        expect(lastDegree).toBe(6);
      } else {
        expect(lastDegree).toBe(1);
      }
    }
  });

  it('forbids tritone leaps on Lv.1-Lv.3 in major mode', () => {
    for (const pitchDifficulty of [1, 2, 3] as DifficultyLevel[]) {
      const score = generateScore({
        pitchDifficulty,
        rhythmDifficulty: 2,
        mode: 'major',
        timeSignature: '4/4',
        measureCount: 12,
        seed: `NO-TRITONE-${pitchDifficulty}`,
      });
      const segs = score.soundingSegments;
      for (let i = 1; i < segs.length; i += 1) {
        const diff = Math.abs(segs[i].pitch.semitoneOffset - segs[i - 1].pitch.semitoneOffset);
        expect(diff).not.toBe(6);
      }
    }
  });
});
