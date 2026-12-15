import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GeneratorConfig,
  MeasureAccuracy,
  MicSettings,
  PitchGrade,
  PitchSample,
  ReferenceMode,
  Score,
  TransportSnapshot,
} from '../music/types';
import { generateReadableSeed } from '../music/prng';
import { generateScore } from '../music/generator';
import {
  computeCentsDiff,
  gradeCents,
  midiToFreq,
  offsetToMidi,
  semitoneOffsetToJianpu,
} from '../music/theory';
import { StudioSynth } from '../audio/synth';
import { TransportScheduler } from '../audio/scheduler';
import {
  computeMeasureAccuracies,
  evaluatePitchAtTick,
  MicPitchTracker,
} from '../audio/pitchTracker';
import { useLocalStorageState } from './useLocalStorageState';

export interface LivePitchHud {
  rms: number;
  frequency: number | null;
  clarity: number;
  detectedMidi: number | null;
  detectedJianpuLabel: string;
  targetJianpuLabel: string;
  centsDiff: number | null;
  octaveShift: number;
  grade: PitchGrade;
}

const DEFAULT_GENERATOR_CONFIG: GeneratorConfig = {
  pitchDifficulty: 2,
  rhythmDifficulty: 2,
  mode: 'major',
  timeSignature: '4/4',
  measureCount: 8,
  seed: 'ORPH-2026A',
};

const DEFAULT_MIC_SETTINGS: MicSettings = {
  rmsThreshold: 0.015,
  clarityThreshold: 0.78,
  latencyMs: 40,
  echoCancellation: false,
};

const IDLE_SNAPSHOT: TransportSnapshot = {
  mode: 'idle',
  phase: 'idle',
  currentTick: 0,
  currentMeasure: 0,
  beatInMeasure: 0,
  countinRemaining: 0,
  activeEventId: null,
  activeSegmentId: null,
  singElapsedSec: 0,
  isLoopPass: 0,
};

const IDLE_HUD: LivePitchHud = {
  rms: 0,
  frequency: null,
  clarity: 0,
  detectedMidi: null,
  detectedJianpuLabel: '—',
  targetJianpuLabel: '—',
  centsDiff: null,
  octaveShift: 0,
  grade: 'unpitched',
};

export function useSightSingingEngine() {
  const [generatorConfig, setGeneratorConfig] = useLocalStorageState<GeneratorConfig>(
    'orpheus:generatorConfig',
    DEFAULT_GENERATOR_CONFIG,
  );
  const [tonicMidi, setTonicMidi] = useLocalStorageState<number>('orpheus:tonicMidi', 60);
  const [bpm, setBpm] = useLocalStorageState<number>('orpheus:bpm', 76);
  const [speedMultiplier, setSpeedMultiplier] = useLocalStorageState<number>(
    'orpheus:speedMultiplier',
    1.0,
  );
  const [loopEnabled, setLoopEnabled] = useLocalStorageState<boolean>(
    'orpheus:loopEnabled',
    false,
  );
  const [countInEnabled, setCountInEnabled] = useLocalStorageState<boolean>(
    'orpheus:countInEnabled',
    true,
  );
  const [referenceMode, setReferenceMode] = useLocalStorageState<ReferenceMode>(
    'orpheus:referenceMode',
    'tonic_and_start',
  );
  const [metronomeEnabled, setMetronomeEnabled] = useLocalStorageState<boolean>(
    'orpheus:metronomeEnabled',
    true,
  );
  const [pianoGuideEnabled, setPianoGuideEnabled] = useLocalStorageState<boolean>(
    'orpheus:pianoGuideEnabled',
    false,
  );
  const [pianoGuideVolume, setPianoGuideVolume] = useLocalStorageState<number>(
    'orpheus:pianoGuideVolume',
    0.26,
  );
  const [octaveInvariant, setOctaveInvariant] = useLocalStorageState<boolean>(
    'orpheus:octaveInvariant',
    false,
  );
  const [micSettings, setMicSettings] = useLocalStorageState<MicSettings>(
    'orpheus:micSettings',
    DEFAULT_MIC_SETTINGS,
  );

  const score: Score = useMemo(() => generateScore(generatorConfig), [generatorConfig]);

  const [startMeasure, setStartMeasureState] = useState<number>(0);
  const [endMeasure, setEndMeasureState] = useState<number>(
    Math.max(0, generatorConfig.measureCount - 1),
  );
  const [freeMicActive, setFreeMicActive] = useState<boolean>(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [transportSnapshot, setTransportSnapshot] = useState<TransportSnapshot>(IDLE_SNAPSHOT);
  const [liveHud, setLiveHud] = useState<LivePitchHud>(IDLE_HUD);
  const [measureAccuracies, setMeasureAccuracies] = useState<Record<number, MeasureAccuracy>>({});
  const [noteGrades, setNoteGrades] = useState<Record<string, PitchGrade>>({});

  // Refs for 60fps Canvas & zero-lag polling
  const pitchSamplesRef = useRef<PitchSample[]>([]);
  const freeSamplesRef = useRef<Array<{ timeSec: number; midi: number; cents: number }>>([]);
  const snapshotRef = useRef<TransportSnapshot>(IDLE_SNAPSHOT);
  const synthRef = useRef<StudioSynth | null>(null);
  const schedulerRef = useRef<TransportScheduler | null>(null);
  const micTrackerRef = useRef<MicPitchTracker>(new MicPitchTracker());

  const ensureAudioEngine = useCallback(() => {
    if (!synthRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      synthRef.current = new StudioSynth(ctx);
      schedulerRef.current = new TransportScheduler(synthRef.current);
    }
    return { synth: synthRef.current, scheduler: schedulerRef.current! };
  }, []);

  // Clamp start/end measures if score length shrinks
  useEffect(() => {
    const maxIdx = score.measures.length - 1;
    setStartMeasureState((prev) => Math.min(prev, maxIdx));
    setEndMeasureState((prev) => {
      if (prev > maxIdx || prev === 0) return maxIdx;
      return prev;
    });
    pitchSamplesRef.current = [];
    setMeasureAccuracies({});
    setNoteGrades({});
  }, [score]);

  useEffect(() => {
    setMicSettings((prev) =>
      prev.clarityThreshold === 0.85
        ? { ...prev, clarityThreshold: DEFAULT_MIC_SETTINGS.clarityThreshold }
        : prev,
    );
  }, [setMicSettings]);

  const recomputeAccuracies = useCallback(() => {
    const acc = computeMeasureAccuracies(pitchSamplesRef.current, score);
    setMeasureAccuracies(acc);

    // Aggregate dominant grade per eventId
    const eventBuckets: Record<string, { perfect: number; close: number; off: number }> = {};
    for (const s of pitchSamplesRef.current) {
      if (s.inAttackGrace || !s.targetEventId || s.grade === 'unpitched') continue;
      if (!eventBuckets[s.targetEventId]) {
        eventBuckets[s.targetEventId] = { perfect: 0, close: 0, off: 0 };
      }
      eventBuckets[s.targetEventId][s.grade] += 1;
    }
    const nextGrades: Record<string, PitchGrade> = {};
    for (const [evId, counts] of Object.entries(eventBuckets)) {
      const total = counts.perfect + counts.close + counts.off;
      if (total === 0) continue;
      const ratio = (counts.perfect + counts.close * 0.5) / total;
      if (ratio >= 0.72) nextGrades[evId] = 'perfect';
      else if (ratio >= 0.42) nextGrades[evId] = 'close';
      else nextGrades[evId] = 'off';
    }
    setNoteGrades(nextGrades);
  }, [score]);

  const stopTransport = useCallback(() => {
    schedulerRef.current?.stop(false);
    snapshotRef.current = IDLE_SNAPSHOT;
    setTransportSnapshot(IDLE_SNAPSHOT);
    if (!freeMicActive) {
      micTrackerRef.current.stop();
    }
    recomputeAccuracies();
  }, [freeMicActive, recomputeAccuracies]);

  // Stop transport cleanly if score changes while running
  useEffect(() => {
    if (snapshotRef.current.mode !== 'idle') {
      stopTransport();
    }
  }, [score, stopTransport]);

  // Sync live scheduler options when BPM, loop, metronome, or piano guide change mid-session
  useEffect(() => {
    schedulerRef.current?.updateLiveOptions({
      tonicMidi,
      bpm,
      speedMultiplier,
      loopEnabled,
      countInEnabled,
      referenceMode,
      metronomeEnabled,
      pianoGuideEnabled,
      pianoGuideVolume,
    });
  }, [
    tonicMidi,
    bpm,
    speedMultiplier,
    loopEnabled,
    countInEnabled,
    referenceMode,
    metronomeEnabled,
    pianoGuideEnabled,
    pianoGuideVolume,
  ]);

  const startTransport = useCallback(
    async (mode: 'listen' | 'sing', overrideStartMeasure?: number, overrideEndMeasure?: number) => {
      const startM = overrideStartMeasure ?? startMeasure;
      const endM = Math.max(startM, overrideEndMeasure ?? endMeasure);

      if (mode === 'sing') {
        try {
          setMicError(null);
          await micTrackerRef.current.start(micSettings.echoCancellation);
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : '无法访问麦克风，请检查浏览器权限与音频设备连接。';
          setMicError(`麦克风启动失败：${message}`);
          return;
        }
        pitchSamplesRef.current = [];
        setMeasureAccuracies({});
        setNoteGrades({});
      }

      const { scheduler } = ensureAudioEngine();
      await scheduler.start({
        score,
        mode,
        tonicMidi,
        bpm,
        speedMultiplier,
        startMeasure: startM,
        endMeasure: endM,
        loopEnabled,
        countInEnabled,
        referenceMode,
        metronomeEnabled,
        pianoGuideEnabled,
        pianoGuideVolume,
        onPassComplete: () => {
          if (mode === 'sing') {
            recomputeAccuracies();
            if (loopEnabled) {
              pitchSamplesRef.current = [];
            }
          }
        },
        onFinish: () => {
          snapshotRef.current = IDLE_SNAPSHOT;
          setTransportSnapshot(IDLE_SNAPSHOT);
          if (mode === 'sing') {
            recomputeAccuracies();
            if (!freeMicActive) {
              micTrackerRef.current.stop();
            }
          }
        },
      });
    },
    [
      bpm,
      countInEnabled,
      endMeasure,
      ensureAudioEngine,
      freeMicActive,
      loopEnabled,
      metronomeEnabled,
      micSettings.echoCancellation,
      pianoGuideEnabled,
      pianoGuideVolume,
      recomputeAccuracies,
      referenceMode,
      score,
      speedMultiplier,
      startMeasure,
      tonicMidi,
    ],
  );

  const selectStartMeasure = useCallback(
    (measureIdx: number, restartIfActive = true) => {
      const clamped = Math.max(0, Math.min(measureIdx, score.measures.length - 1));
      setStartMeasureState(clamped);
      const nextEnd = endMeasure < clamped ? clamped : endMeasure;
      if (endMeasure < clamped) {
        setEndMeasureState(nextEnd);
      }

      if (restartIfActive && snapshotRef.current.mode !== 'idle' && schedulerRef.current) {
        pitchSamplesRef.current = [];
        schedulerRef.current.updateLiveOptions({ endMeasure: nextEnd });
        schedulerRef.current.restartFromMeasure(clamped);
      }
    },
    [endMeasure, score.measures.length],
  );

  const selectEndMeasure = useCallback(
    (measureIdx: number) => {
      const clamped = Math.max(startMeasure, Math.min(measureIdx, score.measures.length - 1));
      setEndMeasureState(clamped);
      schedulerRef.current?.updateLiveOptions({ endMeasure: clamped });
    },
    [score.measures.length, startMeasure],
  );

  const resetRangeToFull = useCallback(() => {
    setStartMeasureState(0);
    setEndMeasureState(score.measures.length - 1);
    if (snapshotRef.current.mode !== 'idle' && schedulerRef.current) {
      pitchSamplesRef.current = [];
      schedulerRef.current.updateLiveOptions({ endMeasure: score.measures.length - 1 });
      schedulerRef.current.restartFromMeasure(0);
    }
  }, [score.measures.length]);

  const stepBackAndRestart = useCallback(() => {
    const activeM =
      snapshotRef.current.mode !== 'idle' ? snapshotRef.current.currentMeasure : startMeasure;
    const targetM = Math.max(0, activeM - 1);
    setStartMeasureState(targetM);
    if (endMeasure < targetM) {
      setEndMeasureState(targetM);
    }
    if (snapshotRef.current.mode !== 'idle' && schedulerRef.current) {
      pitchSamplesRef.current = [];
      schedulerRef.current.restartFromMeasure(targetM);
    } else {
      void startTransport('sing', targetM, Math.max(targetM, endMeasure));
    }
  }, [endMeasure, startMeasure, startTransport]);

  const auditionTonic = useCallback(async () => {
    const { synth } = ensureAudioEngine();
    await synth.ensureResumed();
    synth.stopAll();
    const firstSeg = score.soundingSegments.find(
      (s) => s.measureIndex >= startMeasure && s.measureIndex <= endMeasure,
    );
    const firstNoteMidi = firstSeg
      ? offsetToMidi(firstSeg.pitch.semitoneOffset, tonicMidi)
      : null;
    synth.playReference({
      tonicMidi,
      firstNoteMidi,
      mode: score.config.mode,
      referenceMode: referenceMode === 'off' ? 'tonic' : referenceMode,
      startTime: synth.context.currentTime + 0.02,
    });
  }, [endMeasure, ensureAudioEngine, referenceMode, score, startMeasure, tonicMidi]);

  const previewSingleNote = useCallback(
    async (semitoneOffset: number) => {
      const { synth } = ensureAudioEngine();
      await synth.ensureResumed();
      const midi = offsetToMidi(semitoneOffset, tonicMidi);
      synth.playPianoNote(midiToFreq(midi), synth.context.currentTime + 0.01, 0.45, 0.65);
    },
    [ensureAudioEngine, tonicMidi],
  );

  const toggleFreeMic = useCallback(async () => {
    if (freeMicActive) {
      setFreeMicActive(false);
      if (snapshotRef.current.mode !== 'sing') {
        micTrackerRef.current.stop();
      }
      return;
    }
    try {
      setMicError(null);
      await micTrackerRef.current.start(micSettings.echoCancellation);
      freeSamplesRef.current = [];
      setFreeMicActive(true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : '无法开启麦克风测试，请检查浏览器权限。';
      setMicError(`麦克风启动失败：${message}`);
    }
  }, [freeMicActive, micSettings.echoCancellation]);

  const generateNewScore = useCallback(() => {
    const newSeed = generateReadableSeed();
    setGeneratorConfig((prev) => ({ ...prev, seed: newSeed }));
    setStartMeasureState(0);
    setEndMeasureState(generatorConfig.measureCount - 1);
  }, [generatorConfig.measureCount, setGeneratorConfig]);

  // Restart mic stream automatically if echoCancellation setting changes while active
  useEffect(() => {
    if (
      micTrackerRef.current.isActive &&
      micTrackerRef.current.echoCancellationEnabled !== micSettings.echoCancellation
    ) {
      micTrackerRef.current.start(micSettings.echoCancellation).catch(() => {});
    }
  }, [micSettings.echoCancellation]);

  // Unified rAF loop: polls TransportScheduler + MicPitchTracker at 60fps, throttles React HUD to ~16fps
  useEffect(() => {
    let rafId = 0;
    let lastHudUpdate = 0;
    let lastAccuracyTick = 0;

    const frame = (nowMs: number) => {
      const snap = schedulerRef.current?.getSnapshot() ?? IDLE_SNAPSHOT;
      snapshotRef.current = snap;

      const micOn = micTrackerRef.current.isActive;
      let latestHud: LivePitchHud = IDLE_HUD;

      if (micOn) {
        const micFrame = micTrackerRef.current.readFrame({
          rmsThreshold: micSettings.rmsThreshold,
          clarityThreshold: micSettings.clarityThreshold,
        });

        let detectedLabel = '—';
        if (micFrame.detectedMidi !== null) {
          const roundedOffset = Math.round(micFrame.detectedMidi - tonicMidi);
          const jp = semitoneOffsetToJianpu(roundedOffset);
          const acc = jp.accidental === '#' ? '♯' : jp.accidental === 'b' ? '♭' : '';
          const octTag = jp.octave > 0 ? `+${jp.octave}` : jp.octave < 0 ? `${jp.octave}` : '';
          detectedLabel = `${acc}${jp.degree}${octTag ? `(${octTag})` : ''}`;
        }

        if (snap.mode === 'sing' && snap.phase === 'playing') {
          const ticksPerSec = schedulerRef.current?.getTicksPerSecond() ?? 15;
          const sample = evaluatePitchAtTick({
            timeSec: nowMs / 1000,
            detectedMidi: micFrame.detectedMidi,
            frequency: micFrame.frequency,
            clarity: micFrame.clarity,
            rms: micFrame.rms,
            rawTick: snap.currentTick,
            ticksPerSecond: ticksPerSec,
            latencyMs: micSettings.latencyMs,
            score,
            tonicMidi,
            octaveInvariant,
          });
          pitchSamplesRef.current.push(sample);
          if (pitchSamplesRef.current.length > 5000) {
            pitchSamplesRef.current.shift();
          }

          const targetSeg = score.soundingSegments.find((s) => s.id === sample.targetSegmentId);
          const targetLabel = targetSeg
            ? `${targetSeg.pitch.accidental === '#' ? '♯' : targetSeg.pitch.accidental === 'b' ? '♭' : ''}${targetSeg.pitch.degree}`
            : '休止';

          latestHud = {
            rms: micFrame.rms,
            frequency: micFrame.frequency,
            clarity: micFrame.clarity,
            detectedMidi: micFrame.detectedMidi,
            detectedJianpuLabel: detectedLabel,
            targetJianpuLabel: targetLabel,
            centsDiff: sample.centsDiff,
            octaveShift: sample.octaveShift,
            grade: sample.grade,
          };
        } else {
          // Free singing / mic calibration mode: compare against nearest chromatic semitone in 1=X
          let cents: number | null = null;
          let grade: PitchGrade = 'unpitched';
          if (micFrame.detectedMidi !== null) {
            const nearestMidi = Math.round(micFrame.detectedMidi);
            const res = computeCentsDiff(micFrame.detectedMidi, nearestMidi, false);
            cents = res.cents;
            grade = gradeCents(Math.abs(cents));
            freeSamplesRef.current.push({
              timeSec: nowMs / 1000,
              midi: micFrame.detectedMidi,
              cents,
            });
            if (freeSamplesRef.current.length > 360) {
              freeSamplesRef.current.shift();
            }
          }
          latestHud = {
            rms: micFrame.rms,
            frequency: micFrame.frequency,
            clarity: micFrame.clarity,
            detectedMidi: micFrame.detectedMidi,
            detectedJianpuLabel: detectedLabel,
            targetJianpuLabel: '自由检音',
            centsDiff: cents,
            octaveShift: 0,
            grade,
          };
        }
      } else if (snap.mode === 'listen' && snap.phase === 'playing') {
        const seg = score.soundingSegments.find((s) => s.id === snap.activeSegmentId);
        if (seg) {
          const acc = seg.pitch.accidental === '#' ? '♯' : seg.pitch.accidental === 'b' ? '♭' : '';
          latestHud = {
            ...IDLE_HUD,
            targetJianpuLabel: `${acc}${seg.pitch.degree}`,
          };
        }
      }

      if (nowMs - lastHudUpdate >= 60) {
        lastHudUpdate = nowMs;
        setTransportSnapshot(snap);
        setLiveHud(latestHud);
      }

      if (snap.mode === 'sing' && snap.phase === 'playing' && nowMs - lastAccuracyTick >= 450) {
        lastAccuracyTick = nowMs;
        recomputeAccuracies();
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [
    micSettings.clarityThreshold,
    micSettings.latencyMs,
    micSettings.rmsThreshold,
    octaveInvariant,
    recomputeAccuracies,
    score,
    tonicMidi,
  ]);

  // Cleanup on unmount
  useEffect(() => {
    const tracker = micTrackerRef.current;
    return () => {
      schedulerRef.current?.stop(false);
      tracker.stop();
    };
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (snapshotRef.current.mode === 'sing') {
          stopTransport();
        } else {
          void startTransport('sing');
        }
      } else if (e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        if (snapshotRef.current.mode === 'listen') {
          stopTransport();
        } else {
          void startTransport('listen');
        }
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        if (snapshotRef.current.mode !== 'idle') {
          pitchSamplesRef.current = [];
          void schedulerRef.current?.restartFromMeasure(startMeasure);
        } else {
          void startTransport('sing', startMeasure, endMeasure);
        }
      } else if (e.key === 'ArrowLeft' || e.key === '[') {
        e.preventDefault();
        selectStartMeasure(Math.max(0, startMeasure - 1), true);
      } else if (e.key === 'ArrowRight' || e.key === ']') {
        e.preventDefault();
        selectStartMeasure(Math.min(score.measures.length - 1, startMeasure + 1), true);
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        generateNewScore();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    endMeasure,
    generateNewScore,
    score.measures.length,
    selectStartMeasure,
    startMeasure,
    startTransport,
    stopTransport,
  ]);

  return {
    score,
    generatorConfig,
    setGeneratorConfig,
    tonicMidi,
    setTonicMidi,
    bpm,
    setBpm,
    speedMultiplier,
    setSpeedMultiplier,
    startMeasure,
    endMeasure,
    selectStartMeasure,
    selectEndMeasure,
    resetRangeToFull,
    stepBackAndRestart,
    loopEnabled,
    setLoopEnabled,
    countInEnabled,
    setCountInEnabled,
    referenceMode,
    setReferenceMode,
    metronomeEnabled,
    setMetronomeEnabled,
    pianoGuideEnabled,
    setPianoGuideEnabled,
    pianoGuideVolume,
    setPianoGuideVolume,
    octaveInvariant,
    setOctaveInvariant,
    micSettings,
    setMicSettings,
    freeMicActive,
    toggleFreeMic,
    micError,
    setMicError,
    transportSnapshot,
    snapshotRef,
    pitchSamplesRef,
    freeSamplesRef,
    liveHud,
    measureAccuracies,
    noteGrades,
    startTransport,
    stopTransport,
    auditionTonic,
    previewSingleNote,
    generateNewScore,
  };
}
