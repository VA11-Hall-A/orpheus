import { useEffect, useRef } from 'react';
import { PitchSample, Score, TransportSnapshot } from '../music/types';
import {
  CLOSE_CENTS_THRESHOLD,
  formatJianpuCanvasLabel,
  gradeCents,
  offsetToMidi,
  PERFECT_CENTS_THRESHOLD,
  semitoneOffsetToJianpu,
} from '../music/theory';

interface PitchVisualizerProps {
  score: Score;
  tonicMidi: number;
  startMeasure: number;
  endMeasure: number;
  snapshotRef: React.MutableRefObject<TransportSnapshot>;
  pitchSamplesRef: React.MutableRefObject<PitchSample[]>;
  freeSamplesRef: React.MutableRefObject<Array<{ timeSec: number; midi: number; cents: number }>>;
  freeMicActive: boolean;
}

function gradeStrokeColor(grade: PitchSample['grade']): string {
  switch (grade) {
    case 'perfect':
      return '#10b981';
    case 'close':
      return '#f59e0b';
    case 'off':
      return '#f43f5e';
    default:
      return '#94a3b8';
  }
}

export function PitchVisualizer({
  score,
  tonicMidi,
  startMeasure,
  endMeasure,
  snapshotRef,
  pitchSamplesRef,
  freeSamplesRef,
  freeMicActive,
}: PitchVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;

    // Compute Y-axis range from score pitches + comfortable padding
    let minOff = 0;
    let maxOff = 12;
    if (score.soundingSegments.length > 0) {
      minOff = Math.min(...score.soundingSegments.map((s) => s.pitch.semitoneOffset));
      maxOff = Math.max(...score.soundingSegments.map((s) => s.pitch.semitoneOffset));
    }
    const minMidiBound = offsetToMidi(minOff - 3, tonicMidi);
    const maxMidiBound = offsetToMidi(maxOff + 3, tonicMidi);

    const draw = (nowMs: number) => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(300, Math.floor(rect.width));
      const height = Math.max(180, Math.floor(rect.height));

      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Clear background
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, width, height);

      const leftAxisW = 54;
      const plotW = width - leftAxisW - 12;
      const topPad = 18;
      const bottomPad = 24;
      const plotH = height - topPad - bottomPad;

      const snap = snapshotRef.current;
      const samples = pitchSamplesRef.current;
      const latestSample = samples[samples.length - 1];
      const rangeStartTick = startMeasure * score.ticksPerMeasure;
      const visibleTicks = Math.max(score.ticksPerMeasure * 2.6, 96);
      const anchorTick =
        snap.mode !== 'idle' && snap.phase === 'playing'
          ? snap.currentTick
          : rangeStartTick;
      const playheadFrac = 0.32;
      const windowLeftTick = anchorTick - visibleTicks * playheadFrac;
      const windowRightTick = windowLeftTick + visibleTicks;
      const nowSec = nowMs / 1000;
      const freeWindowSec = 6;
      const freePts =
        snap.mode === 'idle' && freeMicActive
          ? freeSamplesRef.current.filter((p) => nowSec - p.timeSec <= freeWindowSec)
          : [];

      // Keep every visible vocal point inside the Y range, including off-pitch notes.
      let yMinMidi = minMidiBound;
      let yMaxMidi = maxMidiBound;
      const includeVoiceMidi = (midi: number) => {
        yMinMidi = Math.min(yMinMidi, Math.floor(midi) - 2);
        yMaxMidi = Math.max(yMaxMidi, Math.ceil(midi) + 2);
      };
      if (snap.mode === 'sing') {
        for (const sample of samples) {
          if (sample.tick < windowLeftTick - 10 || sample.tick > windowRightTick + 10) continue;
          if (sample.detectedMidi !== null) {
            includeVoiceMidi(sample.detectedMidi - sample.octaveShift * 12);
          }
        }
      } else {
        for (const point of freePts) {
          includeVoiceMidi(point.midi);
        }
      }

      const midiToY = (midi: number) => {
        const ratio = (midi - yMinMidi) / Math.max(1, yMaxMidi - yMinMidi);
        return topPad + plotH * (1 - ratio);
      };

      // Draw horizontal Jianpu pitch gridlines
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';

      for (let m = Math.ceil(yMinMidi); m <= Math.floor(yMaxMidi); m += 1) {
        const offset = m - tonicMidi;
        const jp = semitoneOffsetToJianpu(offset);
        const y = midiToY(m);
        const isDiatonic = jp.accidental === '';
        const isTonic = offset % 12 === 0;

        if (isTonic) {
          ctx.strokeStyle = 'rgba(59, 130, 246, 0.35)';
          ctx.lineWidth = 1.3;
        } else if (isDiatonic) {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = 1;
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
          ctx.lineWidth = 1;
        }

        ctx.beginPath();
        ctx.moveTo(leftAxisW, y);
        ctx.lineTo(width - 10, y);
        ctx.stroke();

        if (isDiatonic) {
          ctx.fillStyle = isTonic ? '#93c5fd' : '#64748b';
          ctx.textAlign = 'right';
          ctx.fillText(formatJianpuCanvasLabel(jp), leftAxisW - 10, y);
        }
      }

      // Left axis separator
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(leftAxisW, topPad);
      ctx.lineTo(leftAxisW, height - bottomPad);
      ctx.stroke();

      // If idle + freeMicActive, draw recent 6 seconds free vocal curve
      if (snap.mode === 'idle' && freeMicActive) {
        if (freePts.length > 1) {
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          for (let i = 1; i < freePts.length; i += 1) {
            const p0 = freePts[i - 1];
            const p1 = freePts[i];
            if (p1.timeSec - p0.timeSec > 0.18) continue;
            const x0 = leftAxisW + ((p0.timeSec - (nowSec - freeWindowSec)) / freeWindowSec) * plotW;
            const x1 = leftAxisW + ((p1.timeSec - (nowSec - freeWindowSec)) / freeWindowSec) * plotW;
            const y0 = midiToY(p0.midi);
            const y1 = midiToY(p1.midi);
            ctx.strokeStyle = gradeStrokeColor(gradeCents(Math.abs(p1.cents)));
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.stroke();
          }
        }

        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 12px var(--font-sans)';
        ctx.textAlign = 'left';
        ctx.fillText('自由检音滚动窗口（最近 6 秒）· 蓝色横线为主音 1', leftAxisW + 12, height - 10);
        ctx.restore();
        rafId = window.requestAnimationFrame(draw);
        return;
      }

      // Active / Score-aligned Piano Roll window
      const tickToX = (tick: number) =>
        leftAxisW + ((tick - windowLeftTick) / visibleTicks) * plotW;

      // Clip plotting area
      ctx.save();
      ctx.beginPath();
      ctx.rect(leftAxisW, topPad - 4, plotW, plotH + 8);
      ctx.clip();

      // Measure vertical gridlines & labels
      const firstVisibleMeasure = Math.max(0, Math.floor(windowLeftTick / score.ticksPerMeasure));
      const lastVisibleMeasure = Math.min(
        score.measures.length,
        Math.ceil(windowRightTick / score.ticksPerMeasure),
      );

      for (let m = firstVisibleMeasure; m <= lastVisibleMeasure; m += 1) {
        const mTick = m * score.ticksPerMeasure;
        const mx = tickToX(mTick);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(mx, topPad);
        ctx.lineTo(mx, height - bottomPad);
        ctx.stroke();

        if (m < score.measures.length) {
          ctx.fillStyle = m >= startMeasure && m <= endMeasure ? '#93c5fd' : '#475569';
          ctx.textAlign = 'left';
          ctx.font = '600 11px "JetBrains Mono", monospace';
          ctx.fillText(`M${m + 1}`, mx + 5, topPad + 8);
        }

        // Sub-beat lines
        if (m < score.measures.length) {
          for (let b = 1; b < score.beatsPerMeasure; b += 1) {
            const bx = tickToX(mTick + b * score.beatUnitTicks);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
            ctx.beginPath();
            ctx.moveTo(bx, topPad);
            ctx.lineTo(bx, height - bottomPad);
            ctx.stroke();
          }
        }
      }

      // Target sounding segments + green tolerance ribbon
      const semitonePx = plotH / Math.max(1, yMaxMidi - yMinMidi);
      const toleranceHalfPx = Math.max(4, semitonePx * (PERFECT_CENTS_THRESHOLD / 100));

      for (const seg of score.soundingSegments) {
        if (seg.endTickGlobal < windowLeftTick || seg.startTickGlobal > windowRightTick) continue;
        const inSelectedRange =
          seg.measureIndex >= startMeasure && seg.measureIndex <= endMeasure;
        const x1 = tickToX(seg.startTickGlobal);
        const x2 = tickToX(seg.endTickGlobal);
        const segW = Math.max(6, x2 - x1 - 2);
        const targetMidi = offsetToMidi(seg.pitch.semitoneOffset, tonicMidi);
        const cy = midiToY(targetMidi);

        // Green tolerance band
        ctx.fillStyle = inSelectedRange
          ? 'rgba(16, 185, 129, 0.14)'
          : 'rgba(148, 163, 184, 0.06)';
        ctx.fillRect(x1, cy - toleranceHalfPx, segW, toleranceHalfPx * 2);

        // Target note bar
        const isCurrentSeg = snap.mode !== 'idle' && snap.activeSegmentId === seg.id;
        ctx.fillStyle = isCurrentSeg
          ? 'rgba(59, 130, 246, 0.55)'
          : inSelectedRange
            ? 'rgba(59, 130, 246, 0.28)'
            : 'rgba(100, 116, 139, 0.16)';
        ctx.strokeStyle = isCurrentSeg
          ? '#60a5fa'
          : inSelectedRange
            ? 'rgba(96, 165, 250, 0.65)'
            : 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = isCurrentSeg ? 1.8 : 1;

        ctx.beginPath();
        ctx.roundRect(x1, cy - 6, segW, 12, 4);
        ctx.fill();
        ctx.stroke();

        if (segW >= 18) {
          ctx.fillStyle = inSelectedRange ? '#e2e8f0' : '#64748b';
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(formatJianpuCanvasLabel(seg.pitch), x1 + 5, cy + 0.5);
        }
      }

      // Draw continuous vocal pitch trace from samples
      if (samples.length > 1) {
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        for (let i = 1; i < samples.length; i += 1) {
          const s0 = samples[i - 1];
          const s1 = samples[i];
          if (s0.detectedMidi === null || s1.detectedMidi === null) continue;
          if (s1.tick < windowLeftTick || s0.tick > windowRightTick) continue;
          if (s1.tick - s0.tick > 10 || s1.tick < s0.tick) continue;

          const x0 = tickToX(s0.tick);
          const x1 = tickToX(s1.tick);
          // Visual alignment: if octaveInvariant caused an octave jump, show the folded octave or actual?
          // Show actual sung pitch minus folded octaveShift so curve sits directly on the target band when octave-invariant is on!
          const y0 = midiToY(s0.detectedMidi - s0.octaveShift * 12);
          const y1 = midiToY(s1.detectedMidi - s1.octaveShift * 12);

          ctx.strokeStyle = gradeStrokeColor(s1.grade);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      }

      // Playhead line
      const playheadX = tickToX(anchorTick);
      ctx.strokeStyle = snap.mode !== 'idle' ? '#60a5fa' : 'rgba(96, 165, 250, 0.45)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash(snap.mode !== 'idle' ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(playheadX, topPad);
      ctx.lineTo(playheadX, height - bottomPad);
      ctx.stroke();
      ctx.setLineDash([]);

      // Live error whisker & floating cents pill at playhead
      if (
        snap.mode === 'sing' &&
        snap.phase === 'playing' &&
        latestSample &&
        latestSample.detectedMidi !== null &&
        latestSample.centsDiff !== null &&
        latestSample.targetMidi !== null
      ) {
        const vx = tickToX(latestSample.tick);
        const vy = midiToY(latestSample.detectedMidi - latestSample.octaveShift * 12);
        const ty = midiToY(latestSample.targetMidi);
        const col = gradeStrokeColor(latestSample.grade);

        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.moveTo(vx, vy);
        ctx.lineTo(vx, ty);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(vx, vy, 5, 0, Math.PI * 2);
        ctx.fill();

        const centsLabel = `${latestSample.centsDiff >= 0 ? '+' : ''}${Math.round(latestSample.centsDiff)}¢`;
        ctx.font = '700 11px "JetBrains Mono", monospace';
        const pillW = ctx.measureText(centsLabel).width + 12;
        const pillX = Math.min(width - pillW - 14, vx + 8);
        const pillY = Math.max(topPad + 12, Math.min(height - bottomPad - 12, vy - 14));
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(pillX, pillY - 10, pillW, 20, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = col;
        ctx.textAlign = 'left';
        ctx.fillText(centsLabel, pillX + 6, pillY);
      }

      ctx.restore();

      // Bottom legend bar inside canvas
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 11px var(--font-sans)';
      ctx.textAlign = 'left';
      ctx.fillText(
        `图例：蓝色条=目标音高  绿色阴影=±${PERFECT_CENTS_THRESHOLD}¢准音带  人声曲线：绿(≤${PERFECT_CENTS_THRESHOLD}¢) / 琥珀(≤${CLOSE_CENTS_THRESHOLD}¢) / 红(>${CLOSE_CENTS_THRESHOLD}¢)`,
        leftAxisW + 6,
        height - 9,
      );

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [endMeasure, freeMicActive, freeSamplesRef, pitchSamplesRef, score, snapshotRef, startMeasure, tonicMidi]);

  return (
    <div className="canvas-frame">
      <canvas ref={canvasRef} className="pitch-canvas" />
    </div>
  );
}
