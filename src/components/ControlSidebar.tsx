import { useState } from 'react';
import { Check, Copy, Mic, MicOff, Sliders } from 'lucide-react';
import {
  DifficultyLevel,
  GeneratorConfig,
  MeasureCount,
  MicSettings,
  ScaleMode,
  TimeSignature,
} from '../music/types';
import { MODE_LABELS } from '../music/theory';

interface ControlSidebarProps {
  config: GeneratorConfig;
  onChangeConfig: (updater: (prev: GeneratorConfig) => GeneratorConfig) => void;
  micSettings: MicSettings;
  onChangeMicSettings: (updater: (prev: MicSettings) => MicSettings) => void;
  freeMicActive: boolean;
  onToggleFreeMic: () => void;
  liveRms: number;
}

const PITCH_LEVEL_DESCS: Record<DifficultyLevel, string> = {
  1: 'Lv.1 · 级进入门（相邻二度，1–5 内）',
  2: 'Lv.2 · 级进与三度小跳（1–1̇）',
  3: 'Lv.3 · 四五度跳进（5̣–2̇，无三全音）',
  4: 'Lv.4 · 六七八度大跳（5̣–3̇）',
  5: 'Lv.5 · 宽音程 + 变化经过音（♯4/♭7）',
};

const RHYTHM_LEVEL_DESCS: Record<DifficultyLevel, string> = {
  1: 'Lv.1 · 二分 / 四分 / 全音符稳拍',
  2: 'Lv.2 · 成对八分音符与少量休止',
  3: 'Lv.3 · 附点节奏与小切分',
  4: 'Lv.4 · 十六分音符组合与附点八分',
  5: 'Lv.5 · 三连音与跨拍延音切分',
};

const LEVELS: DifficultyLevel[] = [1, 2, 3, 4, 5];
const MEASURE_COUNTS: MeasureCount[] = [4, 8, 12, 16];
const TIME_SIGNATURES: TimeSignature[] = ['2/4', '3/4', '4/4', '6/8'];

export function ControlSidebar({
  config,
  onChangeConfig,
  micSettings,
  onChangeMicSettings,
  freeMicActive,
  onToggleFreeMic,
  liveRms,
}: ControlSidebarProps) {
  const [seedDraft, setSeedDraft] = useState(config.seed);
  const [copied, setCopied] = useState(false);

  // Sync draft when external random seed changes
  if (seedDraft !== config.seed && document.activeElement?.id !== 'seed-input') {
    setSeedDraft(config.seed);
  }

  const handleCopySeed = async () => {
    try {
      await navigator.clipboard.writeText(config.seed);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore clipboard failure
    }
  };

  const applySeed = () => {
    const trimmed = seedDraft.trim();
    if (!trimmed) return;
    onChangeConfig((prev) => ({ ...prev, seed: trimmed }));
  };

  const rmsPct = Math.min(100, Math.round((liveRms / 0.14) * 100));
  const gatePct = Math.min(100, Math.round((micSettings.rmsThreshold / 0.14) * 100));

  return (
    <aside className="sidebar">
      <section className="card">
        <h2 className="card-title">
          <span>曲谱难度与乐理设置</span>
          <Sliders size={14} color="#6b655c" />
        </h2>

        <div className="field">
          <div className="field-header">
            <span className="field-label">音高差难度</span>
            <span className="field-badge">Lv.{config.pitchDifficulty}</span>
          </div>
          <div className="level-grid">
            {LEVELS.map((lv) => (
              <button
                key={lv}
                type="button"
                className={`level-btn ${config.pitchDifficulty === lv ? 'active' : ''}`}
                onClick={() => onChangeConfig((prev) => ({ ...prev, pitchDifficulty: lv }))}
              >
                {lv}
              </button>
            ))}
          </div>
          <div className="field-desc">{PITCH_LEVEL_DESCS[config.pitchDifficulty]}</div>
        </div>

        <div className="field">
          <div className="field-header">
            <span className="field-label">节奏复杂度</span>
            <span className="field-badge">Lv.{config.rhythmDifficulty}</span>
          </div>
          <div className="level-grid">
            {LEVELS.map((lv) => (
              <button
                key={lv}
                type="button"
                className={`level-btn ${config.rhythmDifficulty === lv ? 'active' : ''}`}
                onClick={() => onChangeConfig((prev) => ({ ...prev, rhythmDifficulty: lv }))}
              >
                {lv}
              </button>
            ))}
          </div>
          <div className="field-desc">{RHYTHM_LEVEL_DESCS[config.rhythmDifficulty]}</div>
        </div>

        <div className="field">
          <div className="field-header">
            <label className="field-label" htmlFor="mode-select">
              调式音阶
            </label>
          </div>
          <select
            id="mode-select"
            className="select-input"
            value={config.mode}
            onChange={(e) =>
              onChangeConfig((prev) => ({ ...prev, mode: e.target.value as ScaleMode }))
            }
          >
            {Object.entries(MODE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="form-grid-2 field">
          <div>
            <div className="field-header">
              <label className="field-label" htmlFor="ts-select">
                拍号
              </label>
            </div>
            <select
              id="ts-select"
              className="select-input"
              value={config.timeSignature}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  timeSignature: e.target.value as TimeSignature,
                }))
              }
            >
              {TIME_SIGNATURES.map((ts) => (
                <option key={ts} value={ts}>
                  {ts}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="field-header">
              <label className="field-label" htmlFor="measures-select">
                总小节数
              </label>
            </div>
            <select
              id="measures-select"
              className="select-input"
              value={config.measureCount}
              onChange={(e) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  measureCount: Number(e.target.value) as MeasureCount,
                }))
              }
            >
              {MEASURE_COUNTS.map((mc) => (
                <option key={mc} value={mc}>
                  {mc} 小节
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <div className="field-header">
            <label className="field-label" htmlFor="seed-input">
              曲谱种子码 (Seed)
            </label>
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 22, padding: '0 7px', fontSize: 11 }}
              onClick={handleCopySeed}
            >
              {copied ? <Check size={11} /> : <Copy size={11} />} {copied ? '已复制' : '复制'}
            </button>
          </div>
          <div className="seed-row">
            <input
              id="seed-input"
              className="text-input"
              value={seedDraft}
              onChange={(e) => setSeedDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applySeed();
              }}
              placeholder="输入 Seed 复现乐谱"
            />
            <button type="button" className="btn btn-sm" style={{ height: 32 }} onClick={applySeed}>
              载入
            </button>
          </div>
          <div className="field-desc">相同配置 + Seed 将生成完全一致的旋律。</div>
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">
          <span>麦克风与声学校准</span>
          <button
            type="button"
            className={`btn btn-sm ${freeMicActive ? 'btn-sing' : ''}`}
            onClick={onToggleFreeMic}
          >
            {freeMicActive ? <Mic size={12} /> : <MicOff size={12} />}
            {freeMicActive ? '自由检音中' : '试麦检音'}
          </button>
        </h2>

        <div className="field">
          <div className="field-header">
            <span className="field-label">实时输入电平</span>
            <span className="field-badge">门限 {micSettings.rmsThreshold.toFixed(3)}</span>
          </div>
          <div className="rms-meter-track">
            <div className="rms-meter-fill" style={{ width: `${rmsPct}%` }} />
            <div className="rms-gate-marker" style={{ left: `${gatePct}%` }} title="静音门限" />
          </div>
        </div>

        <div className="field">
          <div className="field-header">
            <label className="field-label" htmlFor="rms-gate-range">
              静音门限 (抗环境底噪)
            </label>
          </div>
          <input
            id="rms-gate-range"
            className="range-input"
            type="range"
            min={0.004}
            max={0.06}
            step={0.002}
            value={micSettings.rmsThreshold}
            onChange={(e) =>
              onChangeMicSettings((prev) => ({
                ...prev,
                rmsThreshold: Number(e.target.value),
              }))
            }
          />
        </div>

        <div className="field">
          <div className="field-header">
            <label className="field-label" htmlFor="latency-range">
              音频延迟补偿
            </label>
            <span className="field-badge">{micSettings.latencyMs} ms</span>
          </div>
          <input
            id="latency-range"
            className="range-input"
            type="range"
            min={0}
            max={150}
            step={5}
            value={micSettings.latencyMs}
            onChange={(e) =>
              onChangeMicSettings((prev) => ({
                ...prev,
                latencyMs: Number(e.target.value),
              }))
            }
          />
          <div className="field-desc">若音高轨迹整体略滞后节拍线，可适当调高至 50–80ms。</div>
        </div>

        <div className="field">
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            <span className="field-label">无耳机防回声模式</span>
            <input
              type="checkbox"
              checked={micSettings.echoCancellation}
              onChange={(e) =>
                onChangeMicSettings((prev) => ({
                  ...prev,
                  echoCancellation: e.target.checked,
                }))
              }
            />
          </label>
          <div className="field-desc">
            戴耳机请保持关闭（基频最纯净）；外放开钢琴跟唱时建议开启。
          </div>
        </div>
      </section>
    </aside>
  );
}
