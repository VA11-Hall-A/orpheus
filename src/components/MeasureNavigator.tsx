import { ArrowLeft, RotateCcw } from 'lucide-react';
import { MeasureAccuracy } from '../music/types';

interface MeasureNavigatorProps {
  measureCount: number;
  startMeasure: number;
  endMeasure: number;
  currentMeasure: number;
  isActive: boolean;
  accuracies: Record<number, MeasureAccuracy>;
  onSelectStart: (idx: number) => void;
  onSelectEnd: (idx: number) => void;
  onStepBackRestart: () => void;
  onResetFull: () => void;
}

export function MeasureNavigator({
  measureCount,
  startMeasure,
  endMeasure,
  currentMeasure,
  isActive,
  accuracies,
  onSelectStart,
  onSelectEnd,
  onStepBackRestart,
  onResetFull,
}: MeasureNavigatorProps) {
  const indices = Array.from({ length: measureCount }, (_, i) => i);

  return (
    <section className="card measure-nav-card">
      <div className="measure-nav-top">
        <div className="measure-nav-title">
          <span>小节选区与动态起唱</span>
          <span className="badge">
            当前起点：第 {startMeasure + 1} 小节 · 范围 {startMeasure + 1}–{endMeasure + 1}
          </span>
        </div>

        <div className="measure-range-controls">
          <div className="inline-control">
            <label htmlFor="start-m-select">起点</label>
            <select
              id="start-m-select"
              value={startMeasure}
              onChange={(e) => onSelectStart(Number(e.target.value))}
            >
              {indices.map((i) => (
                <option key={i} value={i}>
                  第 {i + 1} 小节
                </option>
              ))}
            </select>
          </div>

          <div className="inline-control">
            <label htmlFor="end-m-select">终点</label>
            <select
              id="end-m-select"
              value={endMeasure}
              onChange={(e) => onSelectEnd(Number(e.target.value))}
            >
              {indices
                .filter((i) => i >= startMeasure)
                .map((i) => (
                  <option key={i} value={i}>
                    第 {i + 1} 小节
                  </option>
                ))}
            </select>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={onStepBackRestart}
            title="唱错时立刻退到上一小节衔接重唱 (←)"
          >
            <ArrowLeft size={13} /> 退一小节重唱
          </button>

          <button type="button" className="btn btn-sm" onClick={onResetFull}>
            <RotateCcw size={12} /> 全曲 (1–{measureCount})
          </button>
        </div>
      </div>

      <div className="measure-pills">
        {indices.map((idx) => {
          const inRange = idx >= startMeasure && idx <= endMeasure;
          const isStart = idx === startMeasure;
          const isCurrent = isActive && idx === currentMeasure;
          const acc = accuracies[idx];
          const pct = acc?.accuracyPercent ?? null;

          let dotColor = '#94a3b8';
          if (pct !== null) {
            if (pct >= 80) dotColor = '#10b981';
            else if (pct >= 55) dotColor = '#f59e0b';
            else dotColor = '#f43f5e';
          }

          return (
            <button
              key={idx}
              type="button"
              className={`measure-pill ${inRange ? 'in-range' : ''} ${isStart ? 'is-start' : ''} ${
                isCurrent ? 'is-current' : ''
              }`}
              onClick={(e) => {
                if (e.shiftKey) {
                  onSelectEnd(idx);
                } else {
                  onSelectStart(idx);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                onSelectEnd(idx);
              }}
              title={`单击：从第 ${idx + 1} 小节起唱；Shift+单击或右键：设为结束小节`}
            >
              <span>M{idx + 1}</span>
              {pct !== null && (
                <>
                  <span className="accuracy-dot" style={{ background: dotColor }} />
                  <span className="accuracy-pct">{pct}%</span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
