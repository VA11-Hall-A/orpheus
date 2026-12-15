import { LivePitchHud } from '../hooks/useSightSingingEngine';
import { TransportSnapshot } from '../music/types';
import { PERFECT_CENTS_THRESHOLD } from '../music/theory';

interface PitchMeterProps {
  hud: LivePitchHud;
  snapshot: TransportSnapshot;
  freeMicActive: boolean;
}

export function PitchMeter({ hud, snapshot, freeMicActive }: PitchMeterProps) {
  const cents = hud.centsDiff;
  const clamped = cents !== null ? Math.max(-100, Math.min(100, cents)) : 0;
  const needlePct = ((clamped + 100) / 200) * 100;

  let gradeColor = '#94a3b8';
  let statusText = '等待发声';
  if (cents !== null) {
    if (hud.grade === 'perfect') {
      gradeColor = '#10b981';
      statusText = '音准稳定 ✓';
    } else if (hud.grade === 'close') {
      gradeColor = '#f59e0b';
      statusText = cents > 0 ? '略偏高 ↑' : '略偏低 ↓';
    } else {
      gradeColor = '#f43f5e';
      statusText = cents > 0 ? '明显偏高 ↑↑' : '明显偏低 ↓↓';
    }
  }

  let phaseClass = 'phase-pill';
  let phaseLabel = freeMicActive ? '自由检音模式' : '待命中 · 按 Space 开始视唱';
  if (snapshot.mode === 'sing') {
    if (snapshot.phase === 'reference') {
      phaseClass = 'phase-pill countin';
      phaseLabel = '正在播放定调音…';
    } else if (snapshot.phase === 'countin') {
      phaseClass = 'phase-pill countin';
      phaseLabel = `预备拍：${snapshot.countinRemaining}`;
    } else {
      phaseClass = 'phase-pill singing';
      phaseLabel = `视唱中 · 第 ${snapshot.currentMeasure + 1} 小节`;
    }
  } else if (snapshot.mode === 'listen') {
    phaseClass = 'phase-pill listening';
    phaseLabel = `示范播放 · 第 ${snapshot.currentMeasure + 1} 小节`;
  }

  const formattedCents =
    cents !== null ? `${cents >= 0 ? '+' : ''}${Math.round(cents)}¢` : '—';

  return (
    <div className="pitch-meter-row">
      <div className="note-compare">
        <div className="note-box">
          <div className="note-box-label">谱面目标音</div>
          <div className="note-box-value" style={{ color: '#93c5fd' }}>
            {hud.targetJianpuLabel}
          </div>
        </div>

        <div className="note-box">
          <div className="note-box-label">麦克风识别</div>
          <div className="note-box-value" style={{ color: gradeColor }}>
            <span>{hud.detectedJianpuLabel}</span>
            {hud.frequency && (
              <span className="note-box-sub">{hud.frequency.toFixed(1)}Hz</span>
            )}
          </div>
        </div>
      </div>

      <div className="cents-gauge">
        <div className="cents-gauge-labels">
          <span style={{ color: '#94a3b8' }}>-100¢ (偏低)</span>
          <span style={{ color: gradeColor, fontWeight: 700 }}>
            {formattedCents} · {statusText}
            {hud.octaveShift !== 0 && ` (${hud.octaveShift > 0 ? '+' : ''}${hud.octaveShift} Oct)`}
          </span>
          <span style={{ color: '#94a3b8' }}>(偏高) +100¢</span>
        </div>

        <div className="cents-track">
          <div
            className="cents-sweet-spot"
            title={`±${PERFECT_CENTS_THRESHOLD}¢ 准音区`}
            style={{
              left: `${50 - PERFECT_CENTS_THRESHOLD / 2}%`,
              width: `${PERFECT_CENTS_THRESHOLD}%`,
            }}
          />
          <div className="cents-center-line" />
          {cents !== null && (
            <div
              className="cents-needle"
              style={{ left: `${needlePct}%`, backgroundColor: gradeColor }}
            />
          )}
        </div>
      </div>

      <div className="monitor-status-right">
        <span className={phaseClass}>{phaseLabel}</span>
        <span style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'var(--font-mono)' }}>
          {hud.clarity > 0
            ? `清晰度 ${(hud.clarity * 100).toFixed(0)}%`
            : `±${PERFECT_CENTS_THRESHOLD}¢ 为绿色准音带`}
        </span>
      </div>
    </div>
  );
}
