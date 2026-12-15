import { PitchGrade, Score, ScoreEvent, TransportSnapshot } from '../music/types';
import { midiToKeyDisplay, midiToKeyLetter, MODE_LABELS } from '../music/theory';

interface JianpuScoreProps {
  score: Score;
  tonicMidi: number;
  bpm: number;
  speedMultiplier: number;
  startMeasure: number;
  endMeasure: number;
  transportSnapshot: TransportSnapshot;
  noteGrades: Record<string, PitchGrade>;
  onSelectStartMeasure: (measureIdx: number) => void;
  onSelectEndMeasure: (measureIdx: number) => void;
  onAuditionMeasure: (measureIdx: number) => void;
  onPreviewNote: (semitoneOffset: number) => void;
}

const MEASURES_PER_ROW = 4;
const ROW_PADDING_X = 16;
const ROW_TOP_Y = 14;
const ROW_HEIGHT = 112;
const MEASURE_WIDTH = 244;

function getUnderlineCount(ev: ScoreEvent): number {
  if (ev.durationTicks <= 3) return 2;
  if (ev.durationTicks < 12) return 1;
  return 0;
}

function getDashCount(durationTicks: number): number {
  if (durationTicks >= 48) return 3;
  if (durationTicks >= 36) return 2;
  if (durationTicks >= 24) return 1;
  return 0;
}

function isDotted(durationTicks: number): boolean {
  return durationTicks === 18 || durationTicks === 9;
}

function gradeColor(grade: PitchGrade | undefined): string | null {
  if (!grade || grade === 'unpitched') return null;
  if (grade === 'perfect') return '#10b981';
  if (grade === 'close') return '#f59e0b';
  return '#f43f5e';
}

interface PositionedEvent {
  ev: ScoreEvent;
  xCenter: number;
  xStart: number;
  xEnd: number;
  underlines: number;
  beatGroup: number;
}

export function JianpuScore({
  score,
  tonicMidi,
  bpm,
  speedMultiplier,
  startMeasure,
  endMeasure,
  transportSnapshot,
  noteGrades,
  onSelectStartMeasure,
  onSelectEndMeasure,
  onAuditionMeasure,
  onPreviewNote,
}: JianpuScoreProps) {
  const rowCount = Math.ceil(score.measures.length / MEASURES_PER_ROW);
  const svgWidth = ROW_PADDING_X * 2 + MEASURES_PER_ROW * MEASURE_WIDTH;
  const svgHeight = ROW_TOP_Y + rowCount * ROW_HEIGHT + 12;

  const beatGroupTicks = score.config.timeSignature === '6/8' ? 18 : 12;
  const tempoSymbol = score.config.timeSignature === '6/8' ? '♪' : '♩';
  const effectiveBpm = Math.round(bpm * speedMultiplier);
  const isActive = transportSnapshot.mode !== 'idle';

  return (
    <section className="card score-card">
      <div className="score-header">
        <div className="score-meta-left">
          <span className="score-key-sig">
            1 = {midiToKeyLetter(tonicMidi)}{' '}
            <span style={{ fontSize: 13, fontWeight: 500, color: '#6b655c' }}>
              ({midiToKeyDisplay(tonicMidi)})
            </span>
          </span>
          <span className="score-key-sig">{score.config.timeSignature}</span>
          <span className="score-tempo">
            {tempoSymbol} = {effectiveBpm}
          </span>
          <div className="score-badges">
            <span className="badge">{MODE_LABELS[score.config.mode]}</span>
            <span className="badge">
              音高 Lv.{score.config.pitchDifficulty} · 节奏 Lv.{score.config.rhythmDifficulty}
            </span>
            <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>
              Seed: {score.seed}
            </span>
          </div>
        </div>
        <div className="score-hint">
          单击小节设起点 · Shift+单击设终点 · 双击试听该小节 · 点击音符可单独试听
        </div>
      </div>

      <div className="score-svg-wrapper">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          width="100%"
          role="img"
          aria-label="简谱视唱谱面"
          style={{ display: 'block', userSelect: 'none' }}
        >
          {score.measures.map((measure) => {
            const mIdx = measure.index;
            const row = Math.floor(mIdx / MEASURES_PER_ROW);
            const col = mIdx % MEASURES_PER_ROW;
            const mx = ROW_PADDING_X + col * MEASURE_WIDTH;
            const my = ROW_TOP_Y + row * ROW_HEIGHT;

            const inRange = mIdx >= startMeasure && mIdx <= endMeasure;
            const isStart = mIdx === startMeasure;
            const isCurrentMeasure = isActive && transportSnapshot.currentMeasure === mIdx;

            const innerLeft = mx + 14;
            const innerWidth = MEASURE_WIDTH - 24;

            // Position each event proportionally by tick duration
            const positioned: PositionedEvent[] = measure.events.map((ev) => {
              const fracStart = ev.startTickInMeasure / score.ticksPerMeasure;
              const fracDur = ev.durationTicks / score.ticksPerMeasure;
              const xStart = innerLeft + fracStart * innerWidth;
              const slotW = fracDur * innerWidth;
              const dashes = getDashCount(ev.durationTicks);
              // When there are augmentation dashes, the digit sits in the first sub-slot
              const digitX = dashes > 0 ? xStart + slotW / ((dashes + 1) * 2) : xStart + slotW / 2;
              return {
                ev,
                xCenter: digitX,
                xStart,
                xEnd: xStart + slotW,
                underlines: getUnderlineCount(ev),
                beatGroup: Math.floor(ev.startTickInMeasure / beatGroupTicks),
              };
            });

            // Compute beat-grouped underlines (1st and 2nd beam)
            const beam1Segments: Array<{ x1: number; x2: number }> = [];
            const beam2Segments: Array<{ x1: number; x2: number }> = [];

            let run1Start: number | null = null;
            let run1End: number | null = null;
            let run1Group = -1;

            let run2Start: number | null = null;
            let run2End: number | null = null;
            let run2Group = -1;

            const flushBeam1 = () => {
              if (run1Start !== null && run1End !== null) {
                beam1Segments.push({ x1: run1Start, x2: run1End });
              }
              run1Start = null;
              run1End = null;
            };
            const flushBeam2 = () => {
              if (run2Start !== null && run2End !== null) {
                beam2Segments.push({ x1: run2Start, x2: run2End });
              }
              run2Start = null;
              run2End = null;
            };

            for (const p of positioned) {
              if (p.underlines >= 1) {
                const leftEdge = p.xCenter - 8;
                const rightEdge = p.xCenter + 8;
                if (run1Start !== null && p.beatGroup === run1Group) {
                  run1End = rightEdge;
                } else {
                  flushBeam1();
                  run1Start = leftEdge;
                  run1End = rightEdge;
                  run1Group = p.beatGroup;
                }
              } else {
                flushBeam1();
              }

              if (p.underlines >= 2) {
                const leftEdge = p.xCenter - 8;
                const rightEdge = p.xCenter + 8;
                if (run2Start !== null && p.beatGroup === run2Group) {
                  run2End = rightEdge;
                } else {
                  flushBeam2();
                  run2Start = leftEdge;
                  run2End = rightEdge;
                  run2Group = p.beatGroup;
                }
              } else {
                flushBeam2();
              }
            }
            flushBeam1();
            flushBeam2();

            // Triplet brackets
            const tripletGroups = new Map<string, PositionedEvent[]>();
            for (const p of positioned) {
              if (p.ev.tripletGroupId) {
                const arr = tripletGroups.get(p.ev.tripletGroupId) ?? [];
                arr.push(p);
                tripletGroups.set(p.ev.tripletGroupId, arr);
              }
            }

            // Playhead x inside this measure
            let playheadX: number | null = null;
            if (isActive && transportSnapshot.phase === 'playing') {
              const tick = transportSnapshot.currentTick;
              if (tick >= measure.startTickGlobal && tick < measure.startTickGlobal + score.ticksPerMeasure) {
                const frac = (tick - measure.startTickGlobal) / score.ticksPerMeasure;
                playheadX = innerLeft + frac * innerWidth;
              }
            }

            const bgFill = isCurrentMeasure
              ? '#eff6ff'
              : inRange
                ? '#ffffff'
                : '#faf8f4';

            return (
              <g
                key={mIdx}
                opacity={inRange ? 1 : 0.45}
                style={{ cursor: 'pointer' }}
                onClick={(e) => {
                  if (e.shiftKey) {
                    onSelectEndMeasure(mIdx);
                  } else {
                    onSelectStartMeasure(mIdx);
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onAuditionMeasure(mIdx);
                }}
              >
                {/* Measure background card */}
                <rect
                  x={mx}
                  y={my}
                  width={MEASURE_WIDTH}
                  height={ROW_HEIGHT - 8}
                  rx={6}
                  fill={bgFill}
                  stroke={isStart ? '#2563eb' : isCurrentMeasure ? '#60a5fa' : '#e7e2d8'}
                  strokeWidth={isStart ? 1.5 : 1}
                />

                {/* Start measure left bar & tag */}
                {isStart && (
                  <>
                    <rect x={mx} y={my} width={4} height={ROW_HEIGHT - 8} rx={2} fill="#2563eb" />
                    <rect x={mx + 26} y={my + 4} width={30} height={14} rx={4} fill="#2563eb" />
                    <text
                      x={mx + 41}
                      y={my + 14}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="700"
                      fill="#ffffff"
                    >
                      起点
                    </text>
                  </>
                )}

                {/* Measure number */}
                <text
                  x={mx + 10}
                  y={my + 15}
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="var(--font-mono)"
                  fill={isStart ? '#2563eb' : '#6b655c'}
                >
                  {mIdx + 1}
                </text>

                {/* Final double barline */}
                {mIdx === score.measures.length - 1 && (
                  <g>
                    <line
                      x1={mx + MEASURE_WIDTH - 8}
                      y1={my + 26}
                      x2={mx + MEASURE_WIDTH - 8}
                      y2={my + 74}
                      stroke="#1c1917"
                      strokeWidth={1.2}
                    />
                    <line
                      x1={mx + MEASURE_WIDTH - 4}
                      y1={my + 26}
                      x2={mx + MEASURE_WIDTH - 4}
                      y2={my + 74}
                      stroke="#1c1917"
                      strokeWidth={3}
                    />
                  </g>
                )}

                {/* Triplet brackets */}
                {Array.from(tripletGroups.entries()).map(([tid, items]) => {
                  if (items.length < 2) return null;
                  const x1 = items[0].xCenter - 7;
                  const x2 = items[items.length - 1].xCenter + 7;
                  const xm = (x1 + x2) / 2;
                  const ty = my + 24;
                  return (
                    <g key={tid}>
                      <path
                        d={`M ${x1} ${ty + 5} L ${x1} ${ty} L ${xm - 7} ${ty} M ${xm + 7} ${ty} L ${x2} ${ty} L ${x2} ${ty + 5}`}
                        fill="none"
                        stroke="#6b655c"
                        strokeWidth={1}
                      />
                      <text
                        x={xm}
                        y={ty + 3}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill="#44403c"
                      >
                        3
                      </text>
                    </g>
                  );
                })}

                {/* Events inside measure */}
                {positioned.map((p, idx) => {
                  const { ev, xCenter, xStart, xEnd, underlines } = p;
                  const isActiveEv = isActive && transportSnapshot.activeEventId === ev.id;
                  const digitY = my + 56;
                  const dashes = getDashCount(ev.durationTicks);
                  const dotted = isDotted(ev.durationTicks);
                  const acc = ev.pitch?.accidental === '#' ? '♯' : ev.pitch?.accidental === 'b' ? '♭' : '';
                  const gColor = gradeColor(noteGrades[ev.id]);

                  // Low octave dot Y sits safely below single/double underlines
                  const lowDotBaseY = my + 66 + underlines * 6;

                  return (
                    <g
                      key={ev.id}
                      onClick={(e) => {
                        if (!ev.isRest && ev.pitch && e.altKey) {
                          e.stopPropagation();
                          onPreviewNote(ev.pitch.semitoneOffset);
                        }
                      }}
                    >
                      {isActiveEv && (
                        <rect
                          x={xCenter - 12}
                          y={my + 28}
                          width={24}
                          height={48}
                          rx={5}
                          fill="rgba(37, 99, 235, 0.14)"
                        />
                      )}

                      {/* Accidental superscript */}
                      {!ev.isRest && acc && (
                        <text
                          x={xCenter - 11}
                          y={digitY - 10}
                          textAnchor="middle"
                          fontSize="11.5"
                          fontWeight="700"
                          fill="#1c1917"
                        >
                          {acc}
                        </text>
                      )}

                      {/* High octave dot(s) */}
                      {!ev.isRest &&
                        ev.pitch &&
                        ev.pitch.octave > 0 &&
                        Array.from({ length: ev.pitch.octave }).map((_, octIdx) => (
                          <circle
                            key={octIdx}
                            cx={xCenter}
                            cy={my + 33 - octIdx * 6}
                            r={2}
                            fill={isActiveEv ? '#2563eb' : '#1c1917'}
                          />
                        ))}

                      {/* Note digit or rest 0 */}
                      <text
                        x={xCenter}
                        y={digitY}
                        textAnchor="middle"
                        fontSize="21"
                        fontWeight="700"
                        fontFamily="var(--font-score)"
                        fill={
                          isActiveEv
                            ? '#2563eb'
                            : ev.isRest
                              ? '#6b655c'
                              : '#1c1917'
                        }
                        onClick={(e) => {
                          if (!ev.isRest && ev.pitch) {
                            e.stopPropagation();
                            onPreviewNote(ev.pitch.semitoneOffset);
                            onSelectStartMeasure(mIdx);
                          }
                        }}
                      >
                        {ev.isRest ? '0' : ev.pitch?.degree ?? '1'}
                      </text>

                      {/* Augmentation dot (for 18 or 9 tick notes) */}
                      {dotted && (
                        <circle
                          cx={xCenter + 11}
                          cy={digitY - 5}
                          r={2.1}
                          fill={isActiveEv ? '#2563eb' : '#1c1917'}
                        />
                      )}

                      {/* Augmentation dashes (-) */}
                      {dashes > 0 &&
                        Array.from({ length: dashes }).map((_, dIdx) => {
                          const slotW = xEnd - xStart;
                          const dashX =
                            xStart + ((dIdx + 1.5) * slotW) / (dashes + 1);
                          return (
                            <line
                              key={dIdx}
                              x1={dashX - 6}
                              y1={digitY - 6}
                              x2={dashX + 6}
                              y2={digitY - 6}
                              stroke={isActiveEv ? '#2563eb' : '#1c1917'}
                              strokeWidth={2}
                              strokeLinecap="round"
                            />
                          );
                        })}

                      {/* Low octave dot(s) */}
                      {!ev.isRest &&
                        ev.pitch &&
                        ev.pitch.octave < 0 &&
                        Array.from({ length: -ev.pitch.octave }).map((_, octIdx) => (
                          <circle
                            key={octIdx}
                            cx={xCenter}
                            cy={lowDotBaseY + octIdx * 6}
                            r={2}
                            fill={isActiveEv ? '#2563eb' : '#1c1917'}
                          />
                        ))}

                      {/* Tie arc to next note in same measure */}
                      {ev.tieToNext && idx + 1 < positioned.length && (
                        <path
                          d={`M ${xCenter + 3} ${my + 32} Q ${(xCenter + positioned[idx + 1].xCenter) / 2} ${my + 19} ${positioned[idx + 1].xCenter - 3} ${my + 32}`}
                          fill="none"
                          stroke="#1c1917"
                          strokeWidth={1.3}
                        />
                      )}

                      {/* Sung note accuracy badge dot */}
                      {gColor && (
                        <circle cx={xCenter} cy={my + 92} r={3.5} fill={gColor} />
                      )}
                    </g>
                  );
                })}

                {/* Beat-grouped single & double underlines */}
                {beam1Segments.map((seg, i) => (
                  <line
                    key={`b1-${i}`}
                    x1={seg.x1}
                    y1={my + 62}
                    x2={seg.x2}
                    y2={my + 62}
                    stroke="#1c1917"
                    strokeWidth={1.7}
                  />
                ))}
                {beam2Segments.map((seg, i) => (
                  <line
                    key={`b2-${i}`}
                    x1={seg.x1}
                    y1={my + 67}
                    x2={seg.x2}
                    y2={my + 67}
                    stroke="#1c1917"
                    strokeWidth={1.7}
                  />
                ))}

                {/* Smooth playhead line */}
                {playheadX !== null && (
                  <line
                    x1={playheadX}
                    y1={my + 18}
                    x2={playheadX}
                    y2={my + ROW_HEIGHT - 14}
                    stroke="#2563eb"
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
