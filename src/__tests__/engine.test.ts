import { describe, expect, it } from 'vitest';
import { analyzeAudioBuffer, sampleTrackAt } from '../audio/analyzer.ts';
import { FFT_HALF, FFT_SIZE, fftReal } from '../audio/fft.ts';
import { computeKenBurnsTransform } from '../cinema/mediaEngine.ts';
import { inferFiligreeArtworkFromPrompt } from '../cinema/filigreeArtworks.ts';
import {
  generateStoryScript,
  inferStoryPresetFromPrompt,
  parseLyrics,
} from '../cinema/storyDirector.ts';
import { getExportDimensions } from '../export/videoExporter.ts';
import {
  MAX_RAMP_GLYPHS,
  computeShapeVectorsFromPixels,
} from '../engine/glyphAtlas.ts';
import { CINEMA_SCENES } from '../engine/shaders/scenes.ts';
import {
  computeCellFlickerRate,
  selectGlyphWithHysteresis,
} from '../engine/webglPipeline.ts';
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

describe('GlyphWave v4 Film-Grade ASCII Engine & Story Director', () => {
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
      expect(f.chroma12.length).toBe(12);
      if (f.vocal > maxVocal) maxVocal = f.vocal;
    }
    expect(maxVocal).toBeGreaterThan(0.5);

    const sampled = sampleTrackAt(track, 5.25);
    expect(sampled.chroma12.length).toBe(12);
    expect(Number.isFinite(sampled.harmonicShift)).toBe(true);
  });

  it('parseLyrics handles both plain lines and [mm:ss.xx] LRC timestamps', () => {
    const plain = parseLyrics('Line one\nLine two\nLine three', 12);
    expect(plain.length).toBe(3);
    expect(plain[0].startTime).toBeCloseTo(0.6, 2);
    expect(plain[2].endTime).toBeCloseTo(11.4, 2);

    const lrc = parseLyrics('[00:02.50] Wings of wax\n[00:07.00] Too close to the sun', 15);
    expect(lrc.length).toBe(2);
    expect(lrc[0].startTime).toBeCloseTo(2.5, 2);
    expect(lrc[0].endTime).toBeCloseTo(7.0, 2);
    expect(lrc[1].text).toBe('Too close to the sun');
  });

  it('inferStoryPresetFromPrompt maps song stories accurately', () => {
    expect(inferStoryPresetFromPrompt('Icarus flying too close to the sun')).toBe('icarus');
    expect(inferStoryPresetFromPrompt('The winner takes it all, standing tall')).toBe('winner-takes-all');
    expect(inferStoryPresetFromPrompt('Walking alone in midnight rain on a city bridge')).toBe('midnight-walk');
    expect(inferStoryPresetFromPrompt('Two figures parting by the ocean waves')).toBe('ocean-farewell');
    expect(inferStoryPresetFromPrompt('Floating among stars in cosmic space')).toBe('cosmic-odyssey');
  });

  it('generateStoryScript builds a continuous 4-act narrative aligned to emotional climax', () => {
    const buf = makeFakeAudioBuffer(22050, 20, (t) => {
      const env = t >= 10 && t <= 16 ? 1.0 : 0.28;
      return Math.sin(2 * Math.PI * 520 * t) * env * 0.7;
    });
    const track = analyzeAudioBuffer(buf, 'Icarus Demo');
    const script = generateStoryScript(track, {
      presetId: 'icarus',
      prompt: 'Icarus reaching for the sun',
      lyricsText: 'Wings of wax\nToo close to the sun',
    });

    expect(script.acts.length).toBe(4);
    expect(script.acts[0].startTime).toBe(0);
    expect(script.acts[3].endTime).toBeCloseTo(20, 4);
    expect(script.acts[2].pose).toBe('reach-sun');
    expect(script.acts[3].pose).toBe('fall');
    expect(script.lyrics.length).toBe(2);

    for (let i = 1; i < script.acts.length; i++) {
      expect(script.acts[i].startTime).toBeCloseTo(script.acts[i - 1].endTime, 5);
    }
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
    const count = 3;
    const atlasW = cellW * count;
    const rgba = new Uint8Array(atlasW * cellH * 4);

    const setPx = (x: number, y: number) => {
      const idx = (y * atlasW + x) * 4;
      rgba[idx] = 255;
      rgba[idx + 1] = 255;
      rgba[idx + 2] = 255;
      rgba[idx + 3] = 255;
    };

    for (let y = 2; y < cellH - 2; y++) {
      setPx(cellW + 3, y);
      setPx(cellW + 4, y);
    }
    for (let x = 1; x < cellW - 1; x++) {
      setPx(cellW * 2 + x, 3);
      setPx(cellW * 2 + x, 4);
    }

    const sv = computeShapeVectorsFromPixels(rgba, atlasW, cellW, cellH, count, 0);
    expect(sv.length).toBe(MAX_RAMP_GLYPHS * 2 * 4);
    expect(sv[0]).toBe(0);
    expect(sv[MAX_RAMP_GLYPHS * 4]).toBe(0);
    expect(sv[1 * 4 + 0]).toBeGreaterThan(sv[1 * 4 + 1]);
    expect(sv[(MAX_RAMP_GLYPHS + 1) * 4 + 1]).toBeGreaterThan(20);
    expect(sv[2 * 4 + 0]).toBeGreaterThan(sv[(MAX_RAMP_GLYPHS + 2) * 4 + 2]);
  });

  it('selectGlyphWithHysteresis eliminates A-B-A oscillation flicker', () => {
    // Simulate minor boundary jitter where bestIdx alternates between 4 and 5 with tiny error diff
    const rawSeq: number[][] = [];
    const calmSeq: number[][] = [];
    let prevCalm = 4;

    for (let t = 0; t < 8; t++) {
      const candidate = t % 2 === 0 ? 4 : 5;
      const candidateErr = 0.08;
      const prevErr = 0.11; // only 0.03 worse than candidate

      rawSeq.push([candidate]);
      prevCalm = selectGlyphWithHysteresis(prevCalm, prevErr, candidate, candidateErr, 0.65, false);
      calmSeq.push([prevCalm]);
    }

    expect(computeCellFlickerRate(rawSeq)).toBeGreaterThan(0.8);
    expect(computeCellFlickerRate(calmSeq)).toBe(0);
  });

  it('computeKenBurnsTransform computes bounded deterministic camera motion', () => {
    const z0 = computeKenBurnsTransform('zoom', 0, 0.2);
    const z1 = computeKenBurnsTransform('zoom', 1, 0.8);
    expect(z1.scale).toBeGreaterThan(z0.scale);

    const p0 = computeKenBurnsTransform('pan', 0, 0.5);
    const p1 = computeKenBurnsTransform('pan', 1, 0.5);
    expect(p0.panX).toBeLessThan(0);
    expect(p1.panX).toBeGreaterThan(0);

    const st = computeKenBurnsTransform('static', 0.5, 0.9);
    expect(st.scale).toBe(1);
    expect(st.panX).toBe(0);
  });

  it('inferFiligreeArtworkFromPrompt routes prompts to all 8 filigree sculptures', () => {
    expect(inferFiligreeArtworkFromPrompt('Velvet crimson rose blooming')).toBe('rose');
    expect(inferFiligreeArtworkFromPrompt('Glowing abyss jellyfish drifting')).toBe('jellyfish');
    expect(inferFiligreeArtworkFromPrompt('Silk koi fish swimming in river ripples')).toBe('koi-silk');
    expect(inferFiligreeArtworkFromPrompt('Beating heart of love and passion')).toBe('heart');
    expect(inferFiligreeArtworkFromPrompt('Cosmic spiral galaxy and nebula stars')).toBe('galaxy');
    expect(inferFiligreeArtworkFromPrompt('Eiffel tower skyline and midnight fireworks')).toBe('tower');
    expect(inferFiligreeArtworkFromPrompt('Winner takes the crown at the summit')).toBe('winner-filigree');
    expect(inferFiligreeArtworkFromPrompt('Icarus flying on wax wings near the sun')).toBe('icarus-filigree');
  });

  it('getExportDimensions returns exact 4:5 Instagram Portrait pixel sizes', () => {
    expect(getExportDimensions('4:5', '720p')).toEqual({ width: 720, height: 900 });
    expect(getExportDimensions('4:5', '1080p')).toEqual({ width: 1080, height: 1350 });
  });
});
