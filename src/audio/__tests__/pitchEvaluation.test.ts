import { describe, expect, it } from 'vitest';
import { generateScore } from '../../music/generator';
import { offsetToMidi } from '../../music/theory';
import { computeMeasureAccuracies, evaluatePitchAtTick, median } from '../pitchTracker';

describe('pitchEvaluation', () => {
  const score = generateScore({
    pitchDifficulty: 1,
    rhythmDifficulty: 1,
    mode: 'major',
    timeSignature: '4/4',
    measureCount: 4,
    seed: 'EVAL-TEST-1',
  });
  const tonicMidi = 60;

  it('computes median properly for odd and even arrays', () => {
    expect(median([60, 72, 61])).toBe(61);
    expect(median([60, 62, 64, 66])).toBe(63);
  });

  it('applies latency compensation and attack grace period', () => {
    const firstSeg = score.soundingSegments[0];
    const targetMidi = offsetToMidi(firstSeg.pitch.semitoneOffset, tonicMidi);
    const ticksPerSecond = 24; // 120 BPM

    // Within first 60ms -> inAttackGrace should be true
    const earlySample = evaluatePitchAtTick({
      timeSec: 0.02,
      detectedMidi: targetMidi + 0.8,
      frequency: 261.6,
      clarity: 0.95,
      rms: 0.05,
      rawTick: firstSeg.startTickGlobal + 0.5,
      ticksPerSecond,
      latencyMs: 0,
      score,
      tonicMidi,
      octaveInvariant: false,
      attackGraceMs: 60,
    });
    expect(earlySample.inAttackGrace).toBe(true);

    // Shifted forward by 50ms latency: rawTick at 0.05s past boundary compensates back into firstSeg
    const latencyTicks = (50 / 1000) * ticksPerSecond;
    const delayedSample = evaluatePitchAtTick({
      timeSec: 0.5,
      detectedMidi: targetMidi + 0.1, // +10 cents
      frequency: 263,
      clarity: 0.95,
      rms: 0.05,
      rawTick: firstSeg.startTickGlobal + firstSeg.durationTicks - 0.1 + latencyTicks,
      ticksPerSecond,
      latencyMs: 50,
      score,
      tonicMidi,
      octaveInvariant: false,
      attackGraceMs: 60,
    });
    expect(delayedSample.targetSegmentId).toBe(firstSeg.id);
    expect(delayedSample.grade).toBe('perfect');
    expect(delayedSample.centsDiff).toBeCloseTo(10, 3);
  });

  it('computes per-measure accuracies while ignoring attack grace samples', () => {
    const m0Seg = score.soundingSegments.find((s) => s.measureIndex === 0)!;
    const m1Seg = score.soundingSegments.find((s) => s.measureIndex === 1)!;
    const m0Midi = offsetToMidi(m0Seg.pitch.semitoneOffset, tonicMidi);
    const m1Midi = offsetToMidi(m1Seg.pitch.semitoneOffset, tonicMidi);
    const ticksPerSecond = 24;

    const samples = [
      // Attack grace off-pitch sample should be ignored
      evaluatePitchAtTick({
        timeSec: 0.01,
        detectedMidi: m0Midi + 2,
        frequency: 300,
        clarity: 0.95,
        rms: 0.05,
        rawTick: m0Seg.startTickGlobal + 0.2,
        ticksPerSecond,
        latencyMs: 0,
        score,
        tonicMidi,
        octaveInvariant: false,
      }),
      // Clean perfect sample in measure 0
      evaluatePitchAtTick({
        timeSec: 0.3,
        detectedMidi: m0Midi + 0.08,
        frequency: 262,
        clarity: 0.96,
        rms: 0.05,
        rawTick: m0Seg.startTickGlobal + 4,
        ticksPerSecond,
        latencyMs: 0,
        score,
        tonicMidi,
        octaveInvariant: false,
      }),
      // Clean off-pitch sample in measure 1
      evaluatePitchAtTick({
        timeSec: 2.3,
        detectedMidi: m1Midi + 0.9,
        frequency: 290,
        clarity: 0.96,
        rms: 0.05,
        rawTick: m1Seg.startTickGlobal + 4,
        ticksPerSecond,
        latencyMs: 0,
        score,
        tonicMidi,
        octaveInvariant: false,
      }),
    ];

    const acc = computeMeasureAccuracies(samples, score);
    expect(acc[0].totalGraded).toBe(1);
    expect(acc[0].accuracyPercent).toBe(100);
    expect(acc[1].totalGraded).toBe(1);
    expect(acc[1].accuracyPercent).toBe(0);
    expect(acc[2].accuracyPercent).toBeNull();
  });
});
