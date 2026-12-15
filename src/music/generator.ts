import {
  DifficultyLevel,
  GeneratorConfig,
  JianpuPitch,
  ScaleMode,
  Score,
  ScoreEvent,
  ScoreMeasure,
  SoundingSegment,
} from './types';
import { createPrng, pickWeighted } from './prng';
import { generateMeasureRhythm, MeasureRole, RhythmCell } from './rhythmCells';
import { getTimeSignatureInfo, semitoneOffsetToJianpu } from './theory';

interface ScaleProfile {
  /** Allowed pitch semitone offsets sorted ascending. */
  pool: number[];
  tonicOptions: number[];
  dominantOptions: number[];
  chromaticNeighbors: Array<{ offset: number; resolution: number; pitch: JianpuPitch }>;
}

function buildScaleProfile(mode: ScaleMode, pitchDifficulty: DifficultyLevel): ScaleProfile {
  // Range bounds depend on difficulty
  const bounds: Record<DifficultyLevel, [number, number]> = {
    1: [0, 7],
    2: [0, 12],
    3: [-5, 14],
    4: [-5, 16],
    5: [-5, 16],
  };

  let [minOff, maxOff] = bounds[pitchDifficulty];
  if (mode === 'minor_la' || mode === 'harmonic_minor_la') {
    minOff = pitchDifficulty <= 2 ? -3 : -5;
    maxOff = pitchDifficulty === 1 ? 4 : pitchDifficulty === 2 ? 9 : 14;
  }

  let pitchClasses: number[];
  if (mode === 'pentatonic') {
    pitchClasses = [0, 2, 4, 7, 9];
  } else {
    pitchClasses = [0, 2, 4, 5, 7, 9, 11];
  }

  const pool: number[] = [];
  for (let oct = -2; oct <= 2; oct += 1) {
    for (const pc of pitchClasses) {
      const off = oct * 12 + pc;
      if (off >= minOff && off <= maxOff) {
        pool.push(off);
      }
    }
  }

  if (mode === 'minor_la' || mode === 'harmonic_minor_la') {
    const tonicOptions = pool.filter((o) => ((o % 12) + 12) % 12 === 9); // degree 6
    const dominantOptions = pool.filter((o) => ((o % 12) + 12) % 12 === 4); // degree 3 (mi)
    const chromaticNeighbors =
      mode === 'harmonic_minor_la'
        ? [
            {
              offset: 8,
              resolution: 9,
              pitch: { degree: 5 as const, accidental: '#' as const, octave: 0, semitoneOffset: 8 },
            },
            {
              offset: -4,
              resolution: -3,
              pitch: { degree: 5 as const, accidental: '#' as const, octave: -1, semitoneOffset: -4 },
            },
          ].filter((c) => c.offset >= minOff && c.resolution <= maxOff)
        : [
            {
              offset: 6,
              resolution: 7,
              pitch: { degree: 4 as const, accidental: '#' as const, octave: 0, semitoneOffset: 6 },
            },
          ];
    return { pool, tonicOptions, dominantOptions, chromaticNeighbors };
  }

  const tonicOptions = pool.filter((o) => ((o % 12) + 12) % 12 === 0); // degree 1
  const dominantOptions = pool.filter((o) => ((o % 12) + 12) % 12 === 7); // degree 5
  const chromaticNeighbors = [
    {
      offset: 6,
      resolution: 7,
      pitch: { degree: 4 as const, accidental: '#' as const, octave: 0, semitoneOffset: 6 },
    },
    {
      offset: 1,
      resolution: 2,
      pitch: { degree: 1 as const, accidental: '#' as const, octave: 0, semitoneOffset: 1 },
    },
    {
      offset: 10,
      resolution: 9,
      pitch: { degree: 7 as const, accidental: 'b' as const, octave: 0, semitoneOffset: 10 },
    },
  ].filter((c) => c.offset >= minOff && c.resolution <= maxOff);

  return { pool, tonicOptions, dominantOptions, chromaticNeighbors };
}

function getMaxJump(level: DifficultyLevel): number {
  switch (level) {
    case 1:
      return 2;
    case 2:
      return 4;
    case 3:
      return 7;
    case 4:
    case 5:
      return 12;
  }
}

function pickNearest(options: number[], target: number): number {
  if (options.length === 0) return target;
  let best = options[0];
  let bestDist = Math.abs(best - target);
  for (let i = 1; i < options.length; i += 1) {
    const d = Math.abs(options[i] - target);
    if (d < bestDist) {
      best = options[i];
      bestDist = d;
    }
  }
  return best;
}

function chooseNextOffset(params: {
  prevOffset: number;
  prevLeap: number;
  profile: ScaleProfile;
  pitchDifficulty: DifficultyLevel;
  prng: () => number;
  targetEndOffset?: number;
  stepsRemainingToEnd?: number;
}): number {
  const { prevOffset, prevLeap, profile, pitchDifficulty, prng, targetEndOffset, stepsRemainingToEnd } = params;
  const maxJump = getMaxJump(pitchDifficulty);
  const { pool } = profile;

  const candidates = pool.filter((off) => {
    const diff = Math.abs(off - prevOffset);
    if (diff > maxJump) return false;
    // Disallow tritone leap on Lv1-3
    if (pitchDifficulty <= 3 && diff === 6) return false;
    return true;
  });

  const safeCandidates = candidates.length > 0 ? candidates : [pickNearest(pool, prevOffset)];

  const weights = safeCandidates.map((off) => {
    const diff = off - prevOffset;
    const absDiff = Math.abs(diff);

    // Base interval weight depending on pitch difficulty
    let w = 1;
    if (absDiff === 0) {
      w = pitchDifficulty <= 2 ? 0.55 : 0.35;
    } else if (absDiff <= 2) {
      w = pitchDifficulty === 1 ? 5.0 : pitchDifficulty === 2 ? 3.4 : 2.2;
    } else if (absDiff <= 4) {
      w = pitchDifficulty === 2 ? 1.8 : pitchDifficulty >= 3 ? 1.7 : 0.2;
    } else if (absDiff <= 7) {
      w = pitchDifficulty >= 3 ? 1.15 : 0.1;
    } else {
      w = pitchDifficulty >= 4 ? 0.65 : 0.05;
    }

    // Leap recovery rule: after a leap >= 5 semitones, favor opposite direction stepwise motion
    if (Math.abs(prevLeap) >= 5) {
      const oppositeDir = Math.sign(diff) === -Math.sign(prevLeap);
      if (oppositeDir && absDiff >= 1 && absDiff <= 2) {
        w *= 4.5;
      } else if (Math.sign(diff) === Math.sign(prevLeap) && absDiff > 0) {
        w *= 0.2;
      }
    }

    // Guide smoothly toward cadence target near phrase endings
    if (targetEndOffset !== undefined && stepsRemainingToEnd !== undefined && stepsRemainingToEnd <= 3) {
      const distAfter = Math.abs(off - targetEndOffset);
      if (stepsRemainingToEnd === 1) {
        return off === targetEndOffset ? 100 : 0.01;
      }
      if (distAfter <= (stepsRemainingToEnd - 1) * maxJump) {
        w *= distAfter <= 4 ? 3.2 : 1.3;
      } else {
        w *= 0.05;
      }
    }

    return w;
  });

  return pickWeighted(safeCandidates, weights, prng);
}

export function generateScore(config: GeneratorConfig): Score {
  const prng = createPrng(config.seed);
  const tsInfo = getTimeSignatureInfo(config.timeSignature);
  const profile = buildScaleProfile(config.mode, config.pitchDifficulty);

  const midMeasureIndex = Math.floor(config.measureCount / 2) - 1;
  const lastMeasureIndex = config.measureCount - 1;

  // Step 1: Build rhythmic skeleton per measure, supporting motif reuse
  const measureRhythms: RhythmCell[] = [];
  for (let m = 0; m < config.measureCount; m += 1) {
    let role: MeasureRole = 'normal';
    if (m === lastMeasureIndex) {
      role = 'final_cadence';
    } else if (config.measureCount >= 8 && m === midMeasureIndex) {
      role = 'mid_cadence';
    }

    // Motif reuse on start of second half of piece
    if (
      config.measureCount >= 8 &&
      m === Math.floor(config.measureCount / 2) &&
      role === 'normal' &&
      prng() < 0.65
    ) {
      measureRhythms.push(measureRhythms[0].map((a) => ({ ...a })));
    } else {
      measureRhythms.push(generateMeasureRhythm(config.timeSignature, config.rhythmDifficulty, role, prng));
    }
  }

  // Step 2: Populate pitches across sounding atoms with musical constraints
  const baseTonic = profile.tonicOptions.includes(0)
    ? 0
    : profile.tonicOptions[0] ?? profile.pool[0];
  const baseDominant = pickNearest(profile.dominantOptions, baseTonic + 5);

  const measures: ScoreMeasure[] = [];
  const allEvents: ScoreEvent[] = [];

  let prevOffset = baseTonic;
  let prevPitch: JianpuPitch = semitoneOffsetToJianpu(baseTonic);
  let prevLeap = 0;
  let globalTripletSeq = 0;
  let pendingChromaticResolution: { offset: number; pitch: JianpuPitch } | null = null;

  for (let m = 0; m < config.measureCount; m += 1) {
    const cell = measureRhythms[m];
    const startTickMeasure = m * tsInfo.ticksPerMeasure;
    const events: ScoreEvent[] = [];
    let tickInMeasure = 0;

    // Count sounding (non-rest, non-tied-continuation) indices in this measure for cadence guidance
    const soundingIndices: number[] = [];
    for (let i = 0; i < cell.length; i += 1) {
      if (!cell[i].isRest && !cell[i].tieFromPrev) {
        soundingIndices.push(i);
      }
    }
    const lastSoundingAtomIdx = soundingIndices[soundingIndices.length - 1] ?? -1;

    let currentTripletId: string | undefined;
    let tripletAccum = 0;

    for (let i = 0; i < cell.length; i += 1) {
      const atom = cell[i];
      if (atom.isTriplet) {
        if (!currentTripletId) {
          globalTripletSeq += 1;
          currentTripletId = `trip-${globalTripletSeq}`;
          tripletAccum = 0;
        }
        tripletAccum += atom.durationTicks;
      } else {
        currentTripletId = undefined;
        tripletAccum = 0;
      }

      const eventId = `m${m}-e${i}`;
      if (atom.isRest) {
        const restEv: ScoreEvent = {
          id: eventId,
          measureIndex: m,
          startTickInMeasure: tickInMeasure,
          startTickGlobal: startTickMeasure + tickInMeasure,
          durationTicks: atom.durationTicks,
          isRest: true,
          tripletGroupId: currentTripletId,
        };
        events.push(restEv);
        allEvents.push(restEv);
        tickInMeasure += atom.durationTicks;
        if (currentTripletId && tripletAccum >= 12) {
          currentTripletId = undefined;
          tripletAccum = 0;
        }
        continue;
      }

      let chosenPitch: JianpuPitch;

      if (atom.tieFromPrev) {
        chosenPitch = { ...prevPitch };
      } else if (m === 0 && i === soundingIndices[0]) {
        // Start comfortably on tonic (or occasionally dominant/mediant at higher levels)
        const startOffset =
          config.pitchDifficulty >= 3 && prng() < 0.28
            ? pickNearest(profile.dominantOptions, baseTonic)
            : baseTonic;
        chosenPitch = semitoneOffsetToJianpu(startOffset);
        prevLeap = 0;
        prevOffset = startOffset;
      } else if (pendingChromaticResolution) {
        chosenPitch = pendingChromaticResolution.pitch;
        prevLeap = pendingChromaticResolution.offset - prevOffset;
        prevOffset = pendingChromaticResolution.offset;
        pendingChromaticResolution = null;
      } else {
        const soundingPos = soundingIndices.indexOf(i);
        const stepsLeftInMeasure = soundingIndices.length - soundingPos;

        let targetEnd: number | undefined;
        if (m === lastMeasureIndex) {
          targetEnd = baseTonic;
        } else if (config.measureCount >= 8 && m === midMeasureIndex) {
          targetEnd = baseDominant;
        }

        // Harmonic minor leading tone (#5 -> 6) or Lv.5 chromatic passing/neighbor tone
        const canInjectChromatic =
          i !== lastSoundingAtomIdx &&
          ((config.mode === 'harmonic_minor_la' && prng() < 0.25) ||
            (config.pitchDifficulty === 5 && prng() < 0.18));

        const matchingChromatic = canInjectChromatic
          ? profile.chromaticNeighbors.find(
              (c) =>
                Math.abs(c.offset - prevOffset) <= 4 &&
                c.offset !== prevOffset,
            )
          : undefined;

        if (matchingChromatic) {
          chosenPitch = { ...matchingChromatic.pitch };
          prevLeap = matchingChromatic.offset - prevOffset;
          prevOffset = matchingChromatic.offset;
          pendingChromaticResolution = {
            offset: matchingChromatic.resolution,
            pitch: semitoneOffsetToJianpu(matchingChromatic.resolution),
          };
        } else {
          const nextOffset = chooseNextOffset({
            prevOffset,
            prevLeap,
            profile,
            pitchDifficulty: config.pitchDifficulty,
            prng,
            targetEndOffset: targetEnd,
            stepsRemainingToEnd: targetEnd !== undefined ? stepsLeftInMeasure : undefined,
          });
          chosenPitch = semitoneOffsetToJianpu(nextOffset);
          prevLeap = nextOffset - prevOffset;
          prevOffset = nextOffset;
        }
      }

      prevPitch = chosenPitch;

      const noteEv: ScoreEvent = {
        id: eventId,
        measureIndex: m,
        startTickInMeasure: tickInMeasure,
        startTickGlobal: startTickMeasure + tickInMeasure,
        durationTicks: atom.durationTicks,
        isRest: false,
        pitch: chosenPitch,
        tieFromPrev: atom.tieFromPrev,
        tieToNext: atom.tieToNext,
        tripletGroupId: currentTripletId,
      };
      events.push(noteEv);
      allEvents.push(noteEv);
      tickInMeasure += atom.durationTicks;

      if (currentTripletId && tripletAccum >= 12) {
        currentTripletId = undefined;
        tripletAccum = 0;
      }
    }

    measures.push({
      index: m,
      startTickGlobal: startTickMeasure,
      events,
    });
  }

  // Step 3: Coalesce tied events into continuous sounding segments
  const soundingSegments: SoundingSegment[] = [];
  for (let i = 0; i < allEvents.length; i += 1) {
    const ev = allEvents[i];
    if (ev.isRest || !ev.pitch) continue;
    if (ev.tieFromPrev && soundingSegments.length > 0) {
      const lastSeg = soundingSegments[soundingSegments.length - 1];
      lastSeg.eventIds.push(ev.id);
      lastSeg.endTickGlobal = ev.startTickGlobal + ev.durationTicks;
      lastSeg.durationTicks += ev.durationTicks;
      continue;
    }
    soundingSegments.push({
      id: `seg-${soundingSegments.length}`,
      eventIds: [ev.id],
      measureIndex: ev.measureIndex,
      startTickGlobal: ev.startTickGlobal,
      endTickGlobal: ev.startTickGlobal + ev.durationTicks,
      durationTicks: ev.durationTicks,
      pitch: ev.pitch,
    });
  }

  return {
    seed: config.seed,
    config: { ...config },
    measures,
    events: allEvents,
    soundingSegments,
    totalTicks: config.measureCount * tsInfo.ticksPerMeasure,
    ticksPerMeasure: tsInfo.ticksPerMeasure,
    beatsPerMeasure: tsInfo.beatsPerMeasure,
    beatUnitTicks: tsInfo.beatUnitTicks,
  };
}
