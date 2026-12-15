import { AlertCircle, X } from 'lucide-react';
import { ControlSidebar } from './components/ControlSidebar';
import { JianpuScore } from './components/JianpuScore';
import { MeasureNavigator } from './components/MeasureNavigator';
import { PitchMeter } from './components/PitchMeter';
import { PitchVisualizer } from './components/PitchVisualizer';
import { TopTransportBar } from './components/TopTransportBar';
import { useSightSingingEngine } from './hooks/useSightSingingEngine';

export function App() {
  const engine = useSightSingingEngine();
  const isActive = engine.transportSnapshot.mode !== 'idle';

  return (
    <div className="app-shell">
      <TopTransportBar
        transportSnapshot={engine.transportSnapshot}
        startMeasure={engine.startMeasure}
        endMeasure={engine.endMeasure}
        tonicMidi={engine.tonicMidi}
        onChangeTonicMidi={engine.setTonicMidi}
        bpm={engine.bpm}
        onChangeBpm={engine.setBpm}
        speedMultiplier={engine.speedMultiplier}
        onChangeSpeed={engine.setSpeedMultiplier}
        loopEnabled={engine.loopEnabled}
        onToggleLoop={() => engine.setLoopEnabled((v) => !v)}
        countInEnabled={engine.countInEnabled}
        onToggleCountIn={() => engine.setCountInEnabled((v) => !v)}
        referenceMode={engine.referenceMode}
        onChangeReferenceMode={engine.setReferenceMode}
        metronomeEnabled={engine.metronomeEnabled}
        onToggleMetronome={() => engine.setMetronomeEnabled((v) => !v)}
        pianoGuideEnabled={engine.pianoGuideEnabled}
        onTogglePianoGuide={() => engine.setPianoGuideEnabled((v) => !v)}
        pianoGuideVolume={engine.pianoGuideVolume}
        onChangePianoGuideVolume={engine.setPianoGuideVolume}
        octaveInvariant={engine.octaveInvariant}
        onToggleOctaveInvariant={() => engine.setOctaveInvariant((v) => !v)}
        onPlayListen={() => void engine.startTransport('listen')}
        onStartSing={() => void engine.startTransport('sing')}
        onStop={engine.stopTransport}
        onRestart={() => {
          if (isActive) {
            engine.selectStartMeasure(engine.startMeasure, true);
          } else {
            void engine.startTransport('sing');
          }
        }}
        onGenerateNew={engine.generateNewScore}
        onAuditionTonic={() => void engine.auditionTonic()}
      />

      <main className="workspace-body">
        <ControlSidebar
          config={engine.generatorConfig}
          onChangeConfig={engine.setGeneratorConfig}
          micSettings={engine.micSettings}
          onChangeMicSettings={engine.setMicSettings}
          freeMicActive={engine.freeMicActive}
          onToggleFreeMic={() => void engine.toggleFreeMic()}
          liveRms={engine.liveHud.rms}
        />

        <div className="main-stage">
          {engine.micError && (
            <div className="error-banner" role="alert">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <AlertCircle size={16} />
                {engine.micError}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => engine.setMicError(null)}
                aria-label="关闭提示"
              >
                <X size={13} />
              </button>
            </div>
          )}

          <MeasureNavigator
            measureCount={engine.score.measures.length}
            startMeasure={engine.startMeasure}
            endMeasure={engine.endMeasure}
            currentMeasure={engine.transportSnapshot.currentMeasure}
            isActive={isActive}
            accuracies={engine.measureAccuracies}
            onSelectStart={(idx) => engine.selectStartMeasure(idx, true)}
            onSelectEnd={engine.selectEndMeasure}
            onStepBackRestart={engine.stepBackAndRestart}
            onResetFull={engine.resetRangeToFull}
          />

          <JianpuScore
            score={engine.score}
            tonicMidi={engine.tonicMidi}
            bpm={engine.bpm}
            speedMultiplier={engine.speedMultiplier}
            startMeasure={engine.startMeasure}
            endMeasure={engine.endMeasure}
            transportSnapshot={engine.transportSnapshot}
            noteGrades={engine.noteGrades}
            onSelectStartMeasure={(idx) => engine.selectStartMeasure(idx, true)}
            onSelectEndMeasure={engine.selectEndMeasure}
            onAuditionMeasure={(idx) => {
              engine.selectStartMeasure(idx, false);
              void engine.startTransport('listen', idx, engine.endMeasure < idx ? idx : engine.endMeasure);
            }}
            onPreviewNote={(offset) => void engine.previewSingleNote(offset)}
          />

          <section className="monitor-card">
            <PitchMeter
              hud={engine.liveHud}
              snapshot={engine.transportSnapshot}
              freeMicActive={engine.freeMicActive}
            />
            <PitchVisualizer
              score={engine.score}
              tonicMidi={engine.tonicMidi}
              startMeasure={engine.startMeasure}
              endMeasure={engine.endMeasure}
              snapshotRef={engine.snapshotRef}
              pitchSamplesRef={engine.pitchSamplesRef}
              freeSamplesRef={engine.freeSamplesRef}
              freeMicActive={engine.freeMicActive}
            />
          </section>
        </div>
      </main>

      <footer className="shortcuts-footer">
        <span>快捷键：</span>
        <span>
          <kbd>Space</kbd> 开始/停止视唱
        </span>
        <span>
          <kbd>P</kbd> 播放/停止示范
        </span>
        <span>
          <kbd>R</kbd> 从当前起点重唱
        </span>
        <span>
          <kbd>←</kbd> / <kbd>→</kbd> 动态切换起始小节
        </span>
        <span>
          <kbd>G</kbd> 生成新谱
        </span>
      </footer>
    </div>
  );
}

export default App;
