import { describe, expect, it } from 'vitest';
import { analyzeAudioBuffer, sampleTrackAt } from '../audio/analyzer.ts';
import { FFT_HALF, FFT_SIZE, fftReal } from '../audio/fft.ts';
import { generateStoryboard } from '../visuals/choreographer.ts';
import { createAsciiGrid } from '../visuals/grid.ts';
import { SCENE_LIST } from '../visuals/scenes/index.ts';

function makeFakeAudioBuffer(
  sampleRate: number,
  durationSec: number,
  fillFn: (t: number, i: number) => number,
): AudioBuffer {
  const length = Math.floor(sampleRate * durationSec);
  const channel = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    channel[i] = fillFn(i / sampleRate, i);
  }
  return {
    sampleRate,
    length,
    duration: durationSec,
    numberOfChannels: 1,
    getChannelData: () => channel,
    copyFromChannel: (dest: Float32Array) => dest.set(channel),
    copyToChannel: (src: Float32Array) => channel.set(src),
  } as unknown as AudioBuffer;
}

describe('GlyphWave DSP & Procedural ASCII Engine', () => {
  it('fftReal detects peak frequency bin on a 440Hz sine wave', () => {
    const sampleRate = 44100;
    const input = new Float32Array(FFT_SIZE);
    for (let i = 0; i < FFT_SIZE; i++) {
      input[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate);
    }
    const mag = new Float32Array(FFT_HALF);
    fftReal(input, mag, true);

    let peakBin = 0;
    let peakVal = -1;
    for (let i = 1; i < FFT_HALF; i++) {
      if (mag[i] > peakVal) {
        peakVal = mag[i];
        peakBin = i;
      }
    }

    const expectedBin = Math.round((440 * FFT_SIZE) / sampleRate); // ~20
    expect(Math.abs(peakBin - expectedBin)).toBeLessThanOrEqual(1);
    // Hann window coherent gain is 0.5 (slightly lower between bins)
    expect(peakVal).toBeGreaterThan(0.4);
  });

  it('analyzeAudioBuffer extracts bounded features, BPM, and sections on a 124 BPM beat', () => {
    const bpm = 124;
    const beatDur = 60 / bpm;
    const buf = makeFakeAudioBuffer(22050, 14, (t) => {
      const beatFrac = (t / beatDur) % 1;
      const kTime = beatFrac * beatDur;
      // Punchy kick every beat + chord harmonic
      const kick =
        kTime < 0.16
          ? Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-kTime * 28)) * kTime) *
            Math.exp(-kTime * 16)
          : 0;
      const pad =
        Math.sin(2 * Math.PI * 220 * t) * 0.2 +
        Math.sin(2 * Math.PI * 660 * t) * 0.15;
      // Stronger second half to trigger section energy contrast
      const gain = t > 6.5 ? 1.0 : 0.35;
      return (kick * 0.8 + pad) * gain;
    });

    const track = analyzeAudioBuffer(buf, 'test-beat.wav');
    expect(track.frames.length).toBeGreaterThan(600);
    expect(track.bpm).toBeGreaterThanOrEqual(65);
    expect(track.bpm).toBeLessThanOrEqual(175);
    expect(Math.abs(track.bpm - 124)).toBeLessThanOrEqual(4);
    expect(track.sections.length).toBeGreaterThanOrEqual(1);
    expect(track.waveformPeaks.length).toBe(400);

    for (const f of track.frames) {
      expect(Number.isFinite(f.energy)).toBe(true);
      expect(f.energy).toBeGreaterThanOrEqual(0);
      expect(f.energy).toBeLessThanOrEqual(1);
      expect(f.bass).toBeGreaterThanOrEqual(0);
      expect(f.bass).toBeLessThanOrEqual(1);
      expect(f.treble).toBeGreaterThanOrEqual(0);
      expect(f.treble).toBeLessThanOrEqual(1);
      expect(f.spectrum32.length).toBe(32);
    }
  });

  it('generateStoryboard continuously covers [0, duration] without gaps', () => {
    const buf = makeFakeAudioBuffer(22050, 18, (t) => Math.sin(2 * Math.PI * 110 * t) * 0.4);
    const track = analyzeAudioBuffer(buf, 'continuous.wav');
    const cues = generateStoryboard(track);

    expect(cues.length).toBeGreaterThanOrEqual(1);
    expect(cues[0].startTime).toBe(0);
    expect(cues[cues.length - 1].endTime).toBeCloseTo(track.duration, 5);

    for (let i = 1; i < cues.length; i++) {
      expect(cues[i].startTime).toBeCloseTo(cues[i - 1].endTime, 5);
    }
  });

  it('all 8 scenes render cleanly onto an AsciiGrid with no NaN or out-of-range values', () => {
    const buf = makeFakeAudioBuffer(22050, 6, (t) =>
      Math.sin(2 * Math.PI * 120 * t) * 0.6 + Math.sin(2 * Math.PI * 2400 * t) * 0.25,
    );
    const track = analyzeAudioBuffer(buf, 'scenes.wav');
    const frame = sampleTrackAt(track, 2.5);
    const grid = createAsciiGrid(80, 24);

    expect(SCENE_LIST.length).toBe(8);

    for (const scene of SCENE_LIST) {
      scene.render(grid, {
        time: 2.5,
        track,
        frame,
        seed: track.seed,
        reactivity: 1.2,
        speed: 1.0,
      });

      for (let i = 0; i < grid.intensity.length; i++) {
        const v = grid.intensity[i];
        const c = grid.colorPos[i];
        expect(Number.isFinite(v)).toBe(true);
        expect(Number.isFinite(c)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1);
      }
    }
  });
});
