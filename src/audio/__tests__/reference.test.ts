import { describe, expect, it, vi } from 'vitest';
import { StudioSynth } from '../synth';

function createReferenceSynth() {
  const synth = Object.create(StudioSynth.prototype) as StudioSynth;
  const playPianoNote = vi.spyOn(synth, 'playPianoNote').mockImplementation(() => undefined);
  return { synth, playPianoNote };
}

describe('reference playback', () => {
  it('sustains the default tonic and starting-note reference', () => {
    const { synth, playPianoNote } = createReferenceSynth();
    const duration = synth.playReference({
      tonicMidi: 60,
      firstNoteMidi: 62,
      mode: 'major',
      referenceMode: 'tonic_and_start',
      startTime: 10,
    });

    expect(duration).toBeCloseTo(2.3, 5);
    expect(playPianoNote).toHaveBeenCalledTimes(2);
    expect(playPianoNote.mock.calls[0].slice(1, 4)).toEqual([10, 0.9, 0.62]);
    expect(playPianoNote.mock.calls[1][1]).toBeCloseTo(11.05, 5);
    expect(playPianoNote.mock.calls[1][2]).toBeCloseTo(1.1, 5);
  });

  it('leaves time for the final cadence note to finish', () => {
    const { synth, playPianoNote } = createReferenceSynth();
    const duration = synth.playReference({
      tonicMidi: 60,
      firstNoteMidi: 62,
      mode: 'major',
      referenceMode: 'cadence',
      startTime: 10,
    });

    expect(duration).toBeCloseTo(2, 5);
    expect(playPianoNote).toHaveBeenCalledTimes(4);
    const lastCall = playPianoNote.mock.calls[3];
    expect(duration).toBeGreaterThanOrEqual(lastCall[1] - 10 + lastCall[2] + 0.065);
  });
});
