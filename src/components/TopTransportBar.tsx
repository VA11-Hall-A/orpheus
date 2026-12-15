import {
  Dices,
  Headphones,
  Mic,
  Music,
  Play,
  Repeat,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { ReferenceMode, TransportSnapshot } from '../music/types';
import { KEY_OPTIONS, midiToKeyDisplay, VOICE_PRESETS } from '../music/theory';

interface TopTransportBarProps {
  transportSnapshot: TransportSnapshot;
  startMeasure: number;
  endMeasure: number;
  tonicMidi: number;
  onChangeTonicMidi: (midi: number) => void;
  bpm: number;
  onChangeBpm: (bpm: number) => void;
  speedMultiplier: number;
  onChangeSpeed: (mult: number) => void;
  loopEnabled: boolean;
  onToggleLoop: () => void;
  countInEnabled: boolean;
  onToggleCountIn: () => void;
  referenceMode: ReferenceMode;
  onChangeReferenceMode: (mode: ReferenceMode) => void;
  metronomeEnabled: boolean;
  onToggleMetronome: () => void;
  pianoGuideEnabled: boolean;
  onTogglePianoGuide: () => void;
  pianoGuideVolume: number;
  onChangePianoGuideVolume: (vol: number) => void;
  octaveInvariant: boolean;
  onToggleOctaveInvariant: () => void;
  onPlayListen: () => void;
  onStartSing: () => void;
  onStop: () => void;
  onRestart: () => void;
  onGenerateNew: () => void;
  onAuditionTonic: () => void;
}

const SPEED_OPTIONS = [0.75, 1.0, 1.15];

export function TopTransportBar({
  transportSnapshot,
  startMeasure,
  endMeasure,
  tonicMidi,
  onChangeTonicMidi,
  bpm,
  onChangeBpm,
  speedMultiplier,
  onChangeSpeed,
  loopEnabled,
  onToggleLoop,
  countInEnabled,
  onToggleCountIn,
  referenceMode,
  onChangeReferenceMode,
  metronomeEnabled,
  onToggleMetronome,
  pianoGuideEnabled,
  onTogglePianoGuide,
  pianoGuideVolume,
  onChangePianoGuideVolume,
  octaveInvariant,
  onToggleOctaveInvariant,
  onPlayListen,
  onStartSing,
  onStop,
  onRestart,
  onGenerateNew,
  onAuditionTonic,
}: TopTransportBarProps) {
  const isListening = transportSnapshot.mode === 'listen';
  const isSinging = transportSnapshot.mode === 'sing';
  const isActive = transportSnapshot.mode !== 'idle';

  const currentPc = ((tonicMidi % 12) + 12) % 12;
  const currentOct = Math.floor(tonicMidi / 12) - 1;

  return (
    <header className="top-bar">
      <div className="brand">
        <div className="brand-icon" aria-hidden="true">
          <Music size={18} />
        </div>
        <div>
          <div className="brand-title">Orpheus · 简谱视唱工坊</div>
          <div className="brand-sub">首调相对音感 · 实时音高追踪</div>
        </div>
      </div>

      <div className="divider-v" />

      <div className="transport-group">
        {isListening ? (
          <button type="button" className="btn btn-danger" onClick={onStop}>
            <Square size={14} /> 停止播放
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={onPlayListen}>
            <Play size={14} /> 播放选区 ({startMeasure + 1}–{endMeasure + 1})
          </button>
        )}

        {isSinging ? (
          <button type="button" className="btn btn-danger" onClick={onStop}>
            <Square size={14} /> 结束视唱
          </button>
        ) : (
          <button type="button" className="btn btn-sing" onClick={onStartSing}>
            <Mic size={14} /> 开始视唱
          </button>
        )}

        <button
          type="button"
          className="btn"
          onClick={onRestart}
          title={`从第 ${startMeasure + 1} 小节重唱 (R)`}
        >
          <RotateCcw size={14} /> 重唱第 {startMeasure + 1} 小节
        </button>

        <button type="button" className="btn" onClick={onGenerateNew} title="生成新谱 (G)">
          <Dices size={14} /> 生成新谱
        </button>
      </div>

      <div className="divider-v" />

      <div className="transport-group">
        <div className="inline-control" title="更改 1 = X 调高仅影响发声和测音音高，简谱数字保持首调不变">
          <label htmlFor="voice-preset-select">音域</label>
          <select
            id="voice-preset-select"
            value={VOICE_PRESETS.some((v) => v.tonicMidi === tonicMidi) ? String(tonicMidi) : 'custom'}
            onChange={(e) => {
              if (e.target.value !== 'custom') {
                onChangeTonicMidi(Number(e.target.value));
              }
            }}
          >
            {VOICE_PRESETS.map((vp) => (
              <option key={vp.id} value={vp.tonicMidi}>
                {vp.label}
              </option>
            ))}
            {!VOICE_PRESETS.some((v) => v.tonicMidi === tonicMidi) && (
              <option value="custom">自定义 (1 = {midiToKeyDisplay(tonicMidi)})</option>
            )}
          </select>
        </div>

        <div className="inline-control">
          <label htmlFor="key-pc-select">1 =</label>
          <select
            id="key-pc-select"
            value={currentPc}
            onChange={(e) => {
              const pc = Number(e.target.value);
              onChangeTonicMidi((currentOct + 1) * 12 + pc);
            }}
          >
            {KEY_OPTIONS.map((k) => (
              <option key={k.pitchClass} value={k.pitchClass}>
                {k.shortName}
              </option>
            ))}
          </select>
          <select
            aria-label="基准八度"
            value={currentOct}
            onChange={(e) => {
              const oct = Number(e.target.value);
              onChangeTonicMidi((oct + 1) * 12 + currentPc);
            }}
          >
            {[2, 3, 4, 5].map((oct) => (
              <option key={oct} value={oct}>
                {oct}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={onAuditionTonic}
            title="试听当前调主音"
          >
            <Volume2 size={13} /> 试听主音
          </button>
        </div>

        <div className="inline-control">
          <label htmlFor="bpm-range">BPM {Math.round(bpm * speedMultiplier)}</label>
          <input
            id="bpm-range"
            type="range"
            min={44}
            max={152}
            step={2}
            value={bpm}
            onChange={(e) => onChangeBpm(Number(e.target.value))}
            style={{ width: 76, accentColor: '#2563eb' }}
          />
          <div className="speed-pills">
            {SPEED_OPTIONS.map((sp) => (
              <button
                key={sp}
                type="button"
                className={`speed-pill ${Math.abs(speedMultiplier - sp) < 0.01 ? 'active' : ''}`}
                onClick={() => onChangeSpeed(sp)}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="toggle-chips">
        <div className="inline-control">
          <label htmlFor="ref-mode-select">起唱定调</label>
          <select
            id="ref-mode-select"
            value={referenceMode}
            onChange={(e) => onChangeReferenceMode(e.target.value as ReferenceMode)}
          >
            <option value="tonic_and_start">主音 + 首音</option>
            <option value="cadence">1-3-5-1 琶音</option>
            <option value="tonic">仅主音</option>
            <option value="off">关闭</option>
          </select>
        </div>

        <button
          type="button"
          className={`chip-toggle ${countInEnabled ? 'active' : ''}`}
          onClick={onToggleCountIn}
          title="视唱前播放一小节预备拍"
        >
          预备拍 {countInEnabled ? '开' : '关'}
        </button>

        <button
          type="button"
          className={`chip-toggle ${metronomeEnabled ? 'active' : ''}`}
          onClick={onToggleMetronome}
        >
          节拍器 {metronomeEnabled ? '开' : '关'}
        </button>

        <button
          type="button"
          className={`chip-toggle ${pianoGuideEnabled ? 'active-green' : ''}`}
          onClick={onTogglePianoGuide}
          title="视唱时轻声播放钢琴引导音（陌生谱先开，熟练后关闭裸唱）"
        >
          <Headphones size={12} /> 钢琴跟唱 {pianoGuideEnabled ? '开' : '关'}
        </button>

        {pianoGuideEnabled && (
          <div className="inline-control" title="钢琴轻声跟唱音量">
            <label htmlFor="guide-vol">音量</label>
            <input
              id="guide-vol"
              type="range"
              min={0.05}
              max={0.65}
              step={0.05}
              value={pianoGuideVolume}
              onChange={(e) => onChangePianoGuideVolume(Number(e.target.value))}
              style={{ width: 58, accentColor: '#047857' }}
            />
          </div>
        )}

        <button
          type="button"
          className={`chip-toggle ${loopEnabled ? 'active' : ''}`}
          onClick={onToggleLoop}
          title="在起止小节之间无限循环"
        >
          <Repeat size={12} /> A–B 循环
        </button>

        <button
          type="button"
          className={`chip-toggle ${octaveInvariant ? 'active' : ''}`}
          onClick={onToggleOctaveInvariant}
          title="开启后唱高或唱低整八度仍计为相对音准正确（±1 Oct）"
        >
          八度等效 {octaveInvariant ? '开' : '关'}
        </button>

        {isActive && (
          <span className="badge" style={{ background: '#eff6ff', color: '#1d4ed8', borderColor: '#bfdbfe' }}>
            {transportSnapshot.phase === 'reference'
              ? '定调中…'
              : transportSnapshot.phase === 'countin'
                ? `预备拍 ${transportSnapshot.countinRemaining}`
                : isSinging
                  ? `视唱第 ${transportSnapshot.currentMeasure + 1} 小节`
                  : `播放第 ${transportSnapshot.currentMeasure + 1} 小节`}
          </span>
        )}
      </div>
    </header>
  );
}
