import { DifficultyLevel, TimeSignature } from './types';
import { pickWeighted } from './prng';
import { getTimeSignatureInfo } from './theory';

export interface RhythmAtom {
  durationTicks: number;
  isRest?: boolean;
  tieToNext?: boolean;
  tieFromPrev?: boolean;
  isTriplet?: boolean;
}

export type RhythmCell = RhythmAtom[];

export type MeasureRole = 'normal' | 'mid_cadence' | 'final_cadence';

// Beat-sized cells for 12-tick quarter beat (2/4, 3/4, 4/4)
const QUARTER_BEAT_CELLS_LV1: RhythmCell[] = [
  [{ durationTicks: 12 }],
  [{ durationTicks: 12 }],
  [{ durationTicks: 12 }],
  [{ durationTicks: 12, isRest: true }],
];

const QUARTER_BEAT_CELLS_LV2: RhythmCell[] = [
  [{ durationTicks: 12 }],
  [{ durationTicks: 6 }, { durationTicks: 6 }],
  [{ durationTicks: 6 }, { durationTicks: 6 }],
  [{ durationTicks: 12, isRest: true }],
  [{ durationTicks: 6, isRest: true }, { durationTicks: 6 }],
];

const QUARTER_BEAT_CELLS_LV3: RhythmCell[] = [
  [{ durationTicks: 12 }],
  [{ durationTicks: 6 }, { durationTicks: 6 }],
  [{ durationTicks: 6, isRest: true }, { durationTicks: 6 }],
  [{ durationTicks: 6 }, { durationTicks: 6, isRest: true }],
];

const QUARTER_BEAT_CELLS_LV4: RhythmCell[] = [
  [{ durationTicks: 6 }, { durationTicks: 3 }, { durationTicks: 3 }],
  [{ durationTicks: 3 }, { durationTicks: 3 }, { durationTicks: 6 }],
  [{ durationTicks: 3 }, { durationTicks: 3 }, { durationTicks: 3 }, { durationTicks: 3 }],
  [{ durationTicks: 9 }, { durationTicks: 3 }],
  [{ durationTicks: 6 }, { durationTicks: 6 }],
  [{ durationTicks: 12 }],
];

const QUARTER_BEAT_CELLS_LV5: RhythmCell[] = [
  [
    { durationTicks: 4, isTriplet: true },
    { durationTicks: 4, isTriplet: true },
    { durationTicks: 4, isTriplet: true },
  ],
  [{ durationTicks: 6 }, { durationTicks: 3 }, { durationTicks: 3 }],
  [{ durationTicks: 3 }, { durationTicks: 3 }, { durationTicks: 6 }],
  [{ durationTicks: 9 }, { durationTicks: 3 }],
  [{ durationTicks: 3 }, { durationTicks: 9 }],
  [{ durationTicks: 6 }, { durationTicks: 6 }],
];

// 2-beat (24-tick) cells for 2/4, 3/4, 4/4
const TWO_BEAT_CELLS: Record<DifficultyLevel, RhythmCell[]> = {
  1: [
    [{ durationTicks: 24 }],
    [{ durationTicks: 12 }, { durationTicks: 12 }],
  ],
  2: [
    [{ durationTicks: 24 }],
    [{ durationTicks: 12 }, { durationTicks: 6 }, { durationTicks: 6 }],
    [{ durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 12 }],
  ],
  3: [
    [{ durationTicks: 18 }, { durationTicks: 6 }],
    [{ durationTicks: 6 }, { durationTicks: 12 }, { durationTicks: 6 }],
    [{ durationTicks: 18 }, { durationTicks: 6 }],
    [{ durationTicks: 6 }, { durationTicks: 12 }, { durationTicks: 6 }],
  ],
  4: [
    [{ durationTicks: 18 }, { durationTicks: 3 }, { durationTicks: 3 }],
    [{ durationTicks: 6 }, { durationTicks: 12 }, { durationTicks: 6 }],
    [{ durationTicks: 18 }, { durationTicks: 6 }],
    [{ durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 3 }, { durationTicks: 3 }, { durationTicks: 6 }],
  ],
  5: [
    [{ durationTicks: 6 }, { durationTicks: 6, tieToNext: true }, { durationTicks: 6, tieFromPrev: true }, { durationTicks: 6 }],
    [{ durationTicks: 12 }, { durationTicks: 6, tieToNext: true }, { durationTicks: 6, tieFromPrev: true }],
    [{ durationTicks: 18 }, { durationTicks: 6 }],
    [
      { durationTicks: 4, isTriplet: true },
      { durationTicks: 4, isTriplet: true },
      { durationTicks: 4, isTriplet: true },
      { durationTicks: 12 },
    ],
  ],
};

// 3-beat (36-tick) cells for 3/4 and 6/8
const COMPOUND_6_8_CELLS: Record<DifficultyLevel, RhythmCell[]> = {
  1: [
    [{ durationTicks: 18 }, { durationTicks: 18 }],
    [{ durationTicks: 12 }, { durationTicks: 6 }, { durationTicks: 18 }],
    [{ durationTicks: 18 }, { durationTicks: 12 }, { durationTicks: 6 }],
  ],
  2: [
    [{ durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 18 }],
    [{ durationTicks: 18 }, { durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 6 }],
    [{ durationTicks: 12 }, { durationTicks: 6 }, { durationTicks: 12 }, { durationTicks: 6 }],
  ],
  3: [
    [{ durationTicks: 6 }, { durationTicks: 12 }, { durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 6 }],
    [{ durationTicks: 9 }, { durationTicks: 3 }, { durationTicks: 6 }, { durationTicks: 18 }],
    [{ durationTicks: 6, isRest: true }, { durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 12 }, { durationTicks: 6 }],
  ],
  4: [
    [{ durationTicks: 9 }, { durationTicks: 3 }, { durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 6 }],
    [{ durationTicks: 6 }, { durationTicks: 3 }, { durationTicks: 3 }, { durationTicks: 6 }, { durationTicks: 12 }, { durationTicks: 6 }],
    [{ durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 3 }, { durationTicks: 3 }, { durationTicks: 18 }],
  ],
  5: [
    [{ durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 6, tieToNext: true }, { durationTicks: 6, tieFromPrev: true }, { durationTicks: 12 }],
    [{ durationTicks: 9 }, { durationTicks: 3 }, { durationTicks: 6 }, { durationTicks: 6, tieToNext: true }, { durationTicks: 6, tieFromPrev: true }, { durationTicks: 6 }],
    [{ durationTicks: 6 }, { durationTicks: 3 }, { durationTicks: 3 }, { durationTicks: 6 }, { durationTicks: 9 }, { durationTicks: 3 }, { durationTicks: 6 }],
  ],
};

function getSingleBeatPool(level: DifficultyLevel): RhythmCell[] {
  switch (level) {
    case 1:
      return QUARTER_BEAT_CELLS_LV1;
    case 2:
      return QUARTER_BEAT_CELLS_LV2;
    case 3:
      return QUARTER_BEAT_CELLS_LV3;
    case 4:
      return QUARTER_BEAT_CELLS_LV4;
    case 5:
      return QUARTER_BEAT_CELLS_LV5;
  }
}

function buildFinalCadence(ts: TimeSignature, level: DifficultyLevel, prng: () => number): RhythmCell {
  if (ts === '2/4') {
    if (level === 1 || prng() < 0.7) {
      return [{ durationTicks: 24 }];
    }
    return [{ durationTicks: 12 }, { durationTicks: 12 }];
  }
  if (ts === '3/4') {
    if (level <= 2 || prng() < 0.65) {
      return [{ durationTicks: 36 }];
    }
    return [{ durationTicks: 12 }, { durationTicks: 24 }];
  }
  if (ts === '6/8') {
    if (level === 1 || prng() < 0.6) {
      return [{ durationTicks: 36 }];
    }
    return [{ durationTicks: 12 }, { durationTicks: 6 }, { durationTicks: 18 }];
  }
  // 4/4
  if (level === 1 && prng() < 0.5) {
    return [{ durationTicks: 48 }];
  }
  if (prng() < 0.55) {
    return [{ durationTicks: 12 }, { durationTicks: 12 }, { durationTicks: 24 }];
  }
  return [{ durationTicks: 24 }, { durationTicks: 24 }];
}

function buildMidCadence(ts: TimeSignature, level: DifficultyLevel, prng: () => number): RhythmCell {
  if (ts === '2/4') {
    return [{ durationTicks: 12 }, { durationTicks: 12 }];
  }
  if (ts === '3/4') {
    return prng() < 0.5 ? [{ durationTicks: 12 }, { durationTicks: 24 }] : [{ durationTicks: 36 }];
  }
  if (ts === '6/8') {
    return [{ durationTicks: 12 }, { durationTicks: 6 }, { durationTicks: 18 }];
  }
  // 4/4
  if (level >= 2 && prng() < 0.5) {
    return [{ durationTicks: 6 }, { durationTicks: 6 }, { durationTicks: 12 }, { durationTicks: 24 }];
  }
  return [{ durationTicks: 12 }, { durationTicks: 12 }, { durationTicks: 24 }];
}

export function generateMeasureRhythm(
  ts: TimeSignature,
  level: DifficultyLevel,
  role: MeasureRole,
  prng: () => number,
): RhythmCell {
  const { ticksPerMeasure } = getTimeSignatureInfo(ts);

  if (role === 'final_cadence') {
    return sanitizeMeasureRhythm(buildFinalCadence(ts, level, prng), ticksPerMeasure);
  }
  if (role === 'mid_cadence' && prng() < 0.85) {
    return sanitizeMeasureRhythm(buildMidCadence(ts, level, prng), ticksPerMeasure);
  }

  if (ts === '6/8') {
    const pool = COMPOUND_6_8_CELLS[level];
    const picked = pool[Math.floor(prng() * pool.length)];
    return sanitizeMeasureRhythm(picked.map((a) => ({ ...a })), ticksPerMeasure);
  }

  const singlePool = getSingleBeatPool(level);
  const twoBeatPool = TWO_BEAT_CELLS[level];
  const atoms: RhythmAtom[] = [];
  let remaining = ticksPerMeasure;

  // On Lv1 4/4 occasionally produce a whole note
  if (ts === '4/4' && level === 1 && prng() < 0.14) {
    return [{ durationTicks: 48 }];
  }

  // On 3/4 Lv1-2 occasionally produce dotted half
  if (ts === '3/4' && level <= 2 && prng() < 0.2) {
    return [{ durationTicks: 36 }];
  }

  while (remaining > 0) {
    const useTwoBeat =
      remaining >= 24 &&
      (remaining === 24 || remaining === 48 || ts === '3/4') &&
      prng() < (level >= 3 ? 0.52 : 0.35);

    const cell = useTwoBeat
      ? twoBeatPool[Math.floor(prng() * twoBeatPool.length)]
      : pickWeighted(
          singlePool,
          singlePool.map((c) => (c.some((a) => a.isRest) ? 0.35 : 1)),
          prng,
        );

    const cellSum = cell.reduce((acc, a) => acc + a.durationTicks, 0);
    if (cellSum <= remaining) {
      for (const atom of cell) {
        atoms.push({ ...atom });
      }
      remaining -= cellSum;
    } else {
      atoms.push({ durationTicks: remaining });
      remaining = 0;
    }
  }

  return sanitizeMeasureRhythm(atoms, ticksPerMeasure);
}

function sanitizeMeasureRhythm(atoms: RhythmAtom[], expectedTicks: number): RhythmCell {
  const cleaned = atoms.map((a) => ({ ...a }));
  // Ensure the first atom of a measure is never a rest if all atoms are rests
  if (cleaned.every((a) => a.isRest)) {
    cleaned[0].isRest = false;
  }
  // Never allow ties attached to rests or dangling ties
  for (let i = 0; i < cleaned.length; i += 1) {
    if (cleaned[i].isRest) {
      cleaned[i].tieToNext = false;
      cleaned[i].tieFromPrev = false;
    }
    if (cleaned[i].tieToNext && (i + 1 >= cleaned.length || cleaned[i + 1].isRest)) {
      cleaned[i].tieToNext = false;
    }
    if (cleaned[i].tieFromPrev && (i - 1 < 0 || !cleaned[i - 1].tieToNext)) {
      cleaned[i].tieFromPrev = false;
    }
  }
  const sum = cleaned.reduce((acc, a) => acc + a.durationTicks, 0);
  if (sum !== expectedTicks && cleaned.length > 0) {
    const diff = expectedTicks - sum;
    cleaned[cleaned.length - 1].durationTicks = Math.max(3, cleaned[cleaned.length - 1].durationTicks + diff);
  }
  return cleaned;
}
