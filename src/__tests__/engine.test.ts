import { describe, expect, it } from 'vitest';
import { analyzeAudioBuffer, sampleTrackAt } from '../audio/analyzer.ts';
import { FFT_HALF, FFT_SIZE, fftReal } from '../audio/fft.ts';
import {
  MAX_RAMP_GLYPHS,
  computeShapeVectorsFromPixels,
} from '../engine/glyphAtlas.ts';
import { CINEMA_SCENES } from '../engine/shaders/scenes.ts';
import { generateStoryboard } from '../visuals/choreographer.ts';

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

describe('GlyphWave v2 DSP, 6D Shape Atlas & Storyboard', () => {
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

    const expectedBin = Math.round((440 * FFT_SIZE) / sampleRate);
    expect(Math.abs(peakBin - expectedBin)).toBeLessThanOrEqual(1);
    expect(peakVal).toBeGreaterThan(0.4);
  });

  it('analyzeAudioBuffer extracts vocal, harmonic, chroma12, mood & BPM features', () => {
    const bpm = 96;
    const beatDur = 60 / bpm;
    const buf = makeFakeAudioBuffer(22050, 14, (t) => {
      const beatFrac = (t / beatDur) % 1;
      const kTime = beatFrac * beatDur;
      const kick =
        kTime < 0.18
          ? Math.sin(2 * Math.PI * (48 + 80 * Math.exp(-kTime * 28)) * kTime) *
            Math.exp(-kTime * 15)
          : 0;
      // Vocal-register melody shifting pitch halfway through
      const leadHz = t > 7.0 ? 660 : 440;
      const vocal = Math.sin(2 * Math.PI * leadHz * t) * 0.35;
      const chord = Math.sin(2 * Math.PI * 220 * t) * 0.2;
      const gain = t > 6.5 ? 1.0 : 0.45;
      return (kick * 0.65 + vocal + chord) * gain;
    });

    const track = analyzeAudioBuffer(buf, 'mainstream-rnb.wav');
    expect(track.frames.length).toBeGreaterThan(600);
    expect(track.bpm).toBeGreaterThanOrEqual(65);
    expect(track.bpm).toBeLessThanOrEqual(175);
    expect(['atmospheric', 'groove', 'cinematic', 'energetic']).toContain(track.mood);
    expect(track.sections.length).toBeGreaterThanOrEqual(1);
    expect(track.waveformPeaks.length).toBe(400);

    let maxVocal = 0;
    for (const f of track.frames) {
      expect(Number.isFinite(f.vocal)).toBe(true);
      expect(Number.isFinite(f.harmonic)).toBe(true);
      expect(Number.isFinite(f.percussive)).toBe(true);
      expect(Number.isFinite(f.harmonicShift)).toBe(true);
      expect(f.vocal).toBeGreaterThanOrEqual(0);
      expect(f.vocal).toBeLessThanOrEqual(1);
      expect(f.harmonic).toBeGreaterThanOrEqual(0);
      expect(f.harmonic).toBeLessThanOrEqual(1);
      expect(f.chroma12.length).toBe(12);
      if (f.vocal > maxVocal) maxVocal = f.vocal;
    }
    expect(maxVocal).toBeGreaterThan(0.5);

    const sampled = sampleTrackAt(track, 5.25);
    expect(sampled.chroma12.length).toBe(12);
    expect(Number.isFinite(sampled.harmonicShift)).toBe(true);
  });

  it('generateStoryboard continuously covers [0, duration] with valid cinema scenes', () => {
    const buf = makeFakeAudioBuffer(22050, 18, (t) => Math.sin(2 * Math.PI * 220 * t) * 0.4);
    const track = analyzeAudioBuffer(buf, 'cinema-continuous.wav');
    const cues = generateStoryboard(track);

    expect(cues.length).toBeGreaterThanOrEqual(1);
    expect(cues[0].startTime).toBe(0);
    expect(cues[cues.length - 1].endTime).toBeCloseTo(track.duration, 5);

    for (let i = 0; i < cues.length; i++) {
      expect(CINEMA_SCENES[cues[i].sceneId]).toBeDefined();
      if (i > 0) {
        expect(cues[i].startTime).toBeCloseTo(cues[i - 1].endTime, 5);
      }
    }
  });

  it('computeShapeVectorsFromPixels distinguishes vertical vs horizontal vs empty glyph shapes', () => {
    const cellW = 12;
    const cellH = 18;
    const count = 3; // col 0 = empty, col 1 = vertical bar |, col 2 = horizontal bar -
    const atlasW = cellW * count;
    const rgba = new Uint8Array(atlasW * cellH * 4);

    const setPx = (x: number, y: number) => {
      const idx = (y * atlasW + x) * 4;
      rgba[idx] = 255;
      rgba[idx + 1] = 255;
      rgba[idx + 2] = 255;
      rgba[idx + 3] = 255;
    };

    // Col 1: vertical bar on left side
    for (let y = 2; y < cellH - 2; y++) {
      setPx(cellW + 3, y);
      setPx(cellW + 4, y);
    }

    // Col 2: horizontal bar across top
    for (let x = 1; x < cellW - 1; x++) {
      setPx(cellW * 2 + x, 3);
      setPx(cellW * 2 + x, 4);
    }

    const sv = computeShapeVectorsFromPixels(rgba, atlasW, cellW, cellH, count, 0);
    expect(sv.length).toBe(MAX_RAMP_GLYPHS * 2 * 4);

    // Col 0 (empty) should be 0 across all 6 components
    expect(sv[0]).toBe(0);
    expect(sv[MAX_RAMP_GLYPHS * 4]).toBe(0);

    // Col 1 (left vertical bar): left column (v0, v2, v4) > right column (v1, v3, v5)
    const c1TopL = sv[1 * 4 + 0];
    const c1TopR = sv[1 * 4 + 1];
    const c1BotL = sv[(MAX_RAMP_GLYPHS + 1) * 4 + 1];
    expect(c1TopL).toBeGreaterThan(c1TopR);
    expect(c1BotL).toBeGreaterThan(20);

    // Col 2 (top horizontal bar): top (v0, v1) >> bottom (v4, v5)
    const c2TopL = sv[2 * 4 + 0];
    const c2TopR = sv[2 * 4 + 1];
    const c2BotR = sv[(MAX_RAMP_GLYPHS + 2) * 4 + 2];
    expect(c2TopL).toBeGreaterThan(c2BotR);
    expect(c2TopR).toBeGreaterThan(c2BotR);
  });
});
