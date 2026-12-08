import { FFT_HALF, FFT_SIZE, fftReal } from './fft.ts';
import type {
  AnalyzedTrack,
  AudioFrame,
  AudioSection,
  MoodProfile,
  SectionType,
} from './types.ts';

const ANALYSIS_FPS = 60;
const EPS = 1e-6;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mixToMono(buffer: AudioBuffer): Float32Array {
  const numChannels = buffer.numberOfChannels;
  const length = buffer.length;
  if (numChannels === 1) {
    return buffer.getChannelData(0);
  }
  const mono = new Float32Array(length);
  const inv = 1 / numChannels;
  for (let ch = 0; ch < numChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] * inv;
    }
  }
  return mono;
}

function percentile95(values: Float32Array): number {
  if (values.length === 0) return EPS;
  const copy = Float32Array.from(values);
  copy.sort();
  const idx = Math.min(copy.length - 1, Math.floor(copy.length * 0.95));
  return Math.max(EPS, copy[idx]);
}

function estimateBpm(
  onsetEnv: Float32Array,
  fps: number,
  duration: number,
): number {
  if (duration < 2.5 || onsetEnv.length < fps * 2) {
    return 120;
  }

  let mean = 0;
  for (let i = 0; i < onsetEnv.length; i++) mean += onsetEnv[i];
  mean /= onsetEnv.length;

  const centered = new Float32Array(onsetEnv.length);
  let totalVar = 0;
  for (let i = 0; i < onsetEnv.length; i++) {
    const d = onsetEnv[i] - mean;
    centered[i] = d;
    totalVar += d * d;
  }
  if (totalVar < EPS) return 120;

  const minBpm = 65;
  const maxBpm = 175;
  let bestScore = -1;
  let bestBpm = 120;

  for (let bpm = minBpm; bpm <= maxBpm; bpm++) {
    const periodFrames = (60 * fps) / bpm;
    const lag1 = Math.round(periodFrames);
    const lag2 = Math.round(periodFrames * 2);
    const lag4 = Math.round(periodFrames * 4);

    let s1 = 0;
    let c1 = 0;
    for (let i = 0; i + lag1 < centered.length; i++) {
      s1 += centered[i] * centered[i + lag1];
      c1++;
    }
    let s2 = 0;
    let c2 = 0;
    for (let i = 0; i + lag2 < centered.length; i++) {
      s2 += centered[i] * centered[i + lag2];
      c2++;
    }
    let s4 = 0;
    let c4 = 0;
    for (let i = 0; i + lag4 < centered.length; i++) {
      s4 += centered[i] * centered[i + lag4];
      c4++;
    }

    const r1 = c1 > 0 ? s1 / c1 : 0;
    const r2 = c2 > 0 ? s2 / c2 : 0;
    const r4 = c4 > 0 ? s4 / c4 : 0;

    // Balanced prior across R&B/hip-hop (85-105), pop/house (110-135), rock/DnB
    const tempoPrior =
      bpm >= 82 && bpm <= 145 ? 1.06 : bpm >= 72 && bpm <= 165 ? 1.0 : 0.92;
    const score = (r1 * 0.52 + r2 * 0.33 + r4 * 0.15) * tempoPrior;

    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
    }
  }

  return bestBpm;
}

function classifyMood(
  frames: AudioFrame[],
  bpm: number,
): MoodProfile {
  if (frames.length === 0) return 'atmospheric';

  let avgPerc = 0;
  let avgHarmonic = 0;
  let avgEnergy = 0;
  for (let i = 0; i < frames.length; i++) {
    avgPerc += frames[i].percussive;
    avgHarmonic += frames[i].harmonic;
    avgEnergy += frames[i].energySmooth;
  }
  const n = frames.length;
  avgPerc /= n;
  avgHarmonic /= n;
  avgEnergy /= n;

  let energyVar = 0;
  for (let i = 0; i < frames.length; i++) {
    const d = frames[i].energySmooth - avgEnergy;
    energyVar += d * d;
  }
  energyVar = Math.sqrt(energyVar / n);

  if (avgPerc < 0.17 && bpm < 105) {
    return 'atmospheric';
  }
  if (energyVar > 0.21 && avgHarmonic > avgPerc * 0.9) {
    return 'cinematic';
  }
  if (bpm >= 75 && bpm <= 115 && avgHarmonic >= 0.22) {
    return 'groove';
  }
  if (bpm > 115 || avgPerc >= 0.26) {
    return 'energetic';
  }
  return 'groove';
}

function detectSections(
  frames: AudioFrame[],
  duration: number,
  bpm: number,
): AudioSection[] {
  if (frames.length === 0 || duration <= 0) {
    return [
      { startTime: 0, endTime: Math.max(0.1, duration), type: 'drop', avgEnergy: 0.5 },
    ];
  }

  const barDur = Math.max(1.0, (60 / bpm) * 4);
  const fps = ANALYSIS_FPS;

  const energies = new Float32Array(frames.length);
  for (let i = 0; i < frames.length; i++) {
    energies[i] = frames[i].energySmooth;
  }
  const sorted = Float32Array.from(energies);
  sorted.sort();
  const p30 = sorted[Math.floor(sorted.length * 0.3)] ?? 0.25;
  const p65 = sorted[Math.floor(sorted.length * 0.65)] ?? 0.6;

  let blockDur = barDur * 4;
  if (duration < 16) blockDur = Math.max(2.0, duration / 3);
  else if (duration < 36) blockDur = barDur * 2;

  const boundaries: number[] = [0];
  let t = blockDur;
  while (t < duration - Math.max(1.5, blockDur * 0.45)) {
    boundaries.push(t);
    t += blockDur;
  }
  boundaries.push(duration);

  const rawBlocks: { startTime: number; endTime: number; avgEnergy: number; slope: number }[] = [];
  for (let b = 0; b < boundaries.length - 1; b++) {
    const sTime = boundaries[b];
    const eTime = boundaries[b + 1];
    const i0 = Math.max(0, Math.floor(sTime * fps));
    const i1 = Math.min(frames.length - 1, Math.floor(eTime * fps));
    let sum = 0;
    let firstHalf = 0;
    let secondHalf = 0;
    const midIdx = (i0 + i1) >> 1;
    let c0 = 0;
    let c1 = 0;
    for (let i = i0; i <= i1; i++) {
      const e = frames[i].energySmooth;
      sum += e;
      if (i <= midIdx) {
        firstHalf += e;
        c0++;
      } else {
        secondHalf += e;
        c1++;
      }
    }
    const avg = sum / Math.max(1, i1 - i0 + 1);
    const slope =
      (c1 > 0 ? secondHalf / c1 : avg) - (c0 > 0 ? firstHalf / c0 : avg);
    rawBlocks.push({ startTime: sTime, endTime: eTime, avgEnergy: avg, slope });
  }

  const sections: AudioSection[] = [];
  for (let b = 0; b < rawBlocks.length; b++) {
    const blk = rawBlocks[b];
    const prev = b > 0 ? rawBlocks[b - 1] : null;
    const next = b < rawBlocks.length - 1 ? rawBlocks[b + 1] : null;
    let type: SectionType = 'verse';

    if (b === 0 && rawBlocks.length >= 3 && blk.avgEnergy <= p65) {
      type = 'intro';
    } else if (
      b === rawBlocks.length - 1 &&
      rawBlocks.length >= 4 &&
      blk.avgEnergy <= (prev?.avgEnergy ?? p65) * 0.92
    ) {
      type = 'outro';
    } else if (
      blk.slope > 0.08 &&
      next &&
      next.avgEnergy >= blk.avgEnergy + 0.06
    ) {
      type = 'buildup';
    } else if (blk.avgEnergy >= p65) {
      type = 'drop';
    } else if (blk.avgEnergy <= p30) {
      type = 'breakdown';
    } else {
      type = 'verse';
    }

    const last = sections[sections.length - 1];
    if (last && last.type === type && blk.endTime - last.startTime <= 16) {
      const totalDur = blk.endTime - last.startTime;
      const oldDur = last.endTime - last.startTime;
      const newDur = blk.endTime - blk.startTime;
      last.avgEnergy =
        (last.avgEnergy * oldDur + blk.avgEnergy * newDur) / Math.max(EPS, totalDur);
      last.endTime = blk.endTime;
    } else {
      sections.push({
        startTime: blk.startTime,
        endTime: blk.endTime,
        type,
        avgEnergy: blk.avgEnergy,
      });
    }
  }

  return sections;
}

function computeWaveformPeaks(mono: Float32Array, bins = 400): Float32Array {
  const peaks = new Float32Array(bins);
  if (mono.length === 0) return peaks;
  const step = mono.length / bins;
  let globalMax = EPS;
  for (let b = 0; b < bins; b++) {
    const start = Math.floor(b * step);
    const end = Math.min(mono.length, Math.max(start + 1, Math.floor((b + 1) * step)));
    let maxAbs = 0;
    const stride = Math.max(1, Math.floor((end - start) / 64));
    for (let i = start; i < end; i += stride) {
      const a = Math.abs(mono[i]);
      if (a > maxAbs) maxAbs = a;
    }
    peaks[b] = maxAbs;
    if (maxAbs > globalMax) globalMax = maxAbs;
  }
  const inv = 1 / globalMax;
  for (let b = 0; b < bins; b++) {
    peaks[b] = clamp01(peaks[b] * inv);
  }
  return peaks;
}

/**
 * Analyzes any AudioBuffer (pop, R&B, hip-hop, rock, acoustic, electronic)
 * using 60fps STFT, 12-bin harmonic chroma, vocal presence, percussive flux,
 * BPM estimation, mood classification, and structural section segmentation.
 */
export function analyzeAudioBuffer(
  audioBuffer: AudioBuffer,
  name: string,
): AnalyzedTrack {
  const sampleRate = audioBuffer.sampleRate;
  const duration = audioBuffer.duration;
  const mono = mixToMono(audioBuffer);
  const hopSize = Math.max(1, Math.round(sampleRate / ANALYSIS_FPS));
  const numFrames = Math.max(1, Math.ceil(duration * ANALYSIS_FPS));

  const binHz = sampleRate / FFT_SIZE;
  const hzToBin = (hz: number) =>
    Math.min(FFT_HALF - 1, Math.max(1, Math.round(hz / binHz)));

  const bSub0 = hzToBin(20);
  const bSub1 = hzToBin(60);
  const bBass1 = hzToBin(200);
  const bLowMid1 = hzToBin(500);
  const bMid1 = hzToBin(2000);
  const bHighMid1 = hzToBin(6000);
  const bTreble1 = hzToBin(16000);

  const bVocal0 = hzToBin(300);
  const bVocal1 = hzToBin(3400);
  const bChroma0 = hzToBin(80);
  const bChroma1 = hzToBin(4000);

  const binToPitchClass = new Int8Array(FFT_HALF);
  binToPitchClass.fill(-1);
  for (let b = bChroma0; b <= bChroma1; b++) {
    const hz = b * binHz;
    if (hz > 0) {
      const midi = Math.round(69 + 12 * Math.log2(hz / 440));
      binToPitchClass[b] = ((midi % 12) + 12) % 12;
    }
  }

  const logBins = new Uint16Array(33);
  const minLog = Math.log(30);
  const maxLog = Math.log(Math.min(16000, sampleRate * 0.48));
  for (let k = 0; k <= 32; k++) {
    const hz = Math.exp(minLog + (k / 32) * (maxLog - minLog));
    logBins[k] = hzToBin(hz);
    if (k > 0 && logBins[k] <= logBins[k - 1]) {
      logBins[k] = Math.min(FFT_HALF - 1, logBins[k - 1] + 1);
    }
  }

  const windowInput = new Float32Array(FFT_SIZE);
  const mag = new Float32Array(FFT_HALF);
  const prevMag = new Float32Array(FFT_HALF);
  const prevChroma = new Float32Array(12);

  const rawRms = new Float32Array(numFrames);
  const rawSub = new Float32Array(numFrames);
  const rawBass = new Float32Array(numFrames);
  const rawLowMid = new Float32Array(numFrames);
  const rawMid = new Float32Array(numFrames);
  const rawHighMid = new Float32Array(numFrames);
  const rawTreble = new Float32Array(numFrames);
  const rawVocal = new Float32Array(numFrames);
  const rawFlux = new Float32Array(numFrames);
  const rawKickFlux = new Float32Array(numFrames);
  const rawSnareFlux = new Float32Array(numFrames);
  const rawChordFlux = new Float32Array(numFrames);
  const rawCentroid = new Float32Array(numFrames);
  const rawFlatness = new Float32Array(numFrames);
  const rawSpectra: Float32Array[] = new Array(numFrames);
  const rawChromas: Float32Array[] = new Array(numFrames);

  for (let f = 0; f < numFrames; f++) {
    const center = f * hopSize;
    const start = center - (FFT_SIZE >> 1);
    let sqSum = 0;
    for (let i = 0; i < FFT_SIZE; i++) {
      const idx = start + i;
      const s = idx >= 0 && idx < mono.length ? mono[idx] : 0;
      windowInput[i] = s;
      sqSum += s * s;
    }
    rawRms[f] = Math.sqrt(sqSum / FFT_SIZE);

    fftReal(windowInput, mag, true);

    const bandEnergy = (b0: number, b1: number) => {
      if (b1 <= b0) return mag[b0] || 0;
      let s = 0;
      for (let b = b0; b <= b1; b++) s += mag[b] * mag[b];
      return Math.sqrt(s / (b1 - b0 + 1));
    };

    rawSub[f] = bandEnergy(bSub0, bSub1);
    rawBass[f] = bandEnergy(bSub1, bBass1);
    rawLowMid[f] = bandEnergy(bBass1, bLowMid1);
    rawMid[f] = bandEnergy(bLowMid1, bMid1);
    rawHighMid[f] = bandEnergy(bMid1, bHighMid1);
    rawTreble[f] = bandEnergy(bHighMid1, bTreble1);
    const vocalBand = bandEnergy(bVocal0, bVocal1);

    let flux = 0;
    let kickFlux = 0;
    let snareFlux = 0;
    let weightedSum = 0;
    let magSum = 0;
    let logSum = 0;
    let flatCount = 0;

    for (let b = 1; b < bTreble1; b++) {
      const m = mag[b];
      const diff = m - prevMag[b];
      if (diff > 0) {
        flux += diff;
        if (b <= bBass1) kickFlux += diff;
        else if (b >= bMid1 && b <= bHighMid1) snareFlux += diff;
      }
      weightedSum += b * binHz * m;
      magSum += m;
      logSum += Math.log(m + 1e-7);
      flatCount++;
      prevMag[b] = m;
    }

    const geomMean = Math.exp(logSum / Math.max(1, flatCount));
    const arithMean = magSum / Math.max(1, flatCount);
    const flatness = arithMean > EPS ? clamp01(geomMean / arithMean) : 0;

    rawFlux[f] = flux;
    rawKickFlux[f] = kickFlux;
    rawSnareFlux[f] = snareFlux;
    rawCentroid[f] = magSum > EPS ? weightedSum / magSum : 0;
    rawFlatness[f] = flatness;
    rawVocal[f] = vocalBand * Math.max(0.25, 1 - flatness * 0.72);

    const chroma = new Float32Array(12);
    for (let b = bChroma0; b <= bChroma1; b++) {
      const pc = binToPitchClass[b];
      if (pc >= 0) {
        chroma[pc] += mag[b] * mag[b];
      }
    }
    let chromaMax = EPS;
    for (let c = 0; c < 12; c++) {
      chroma[c] = Math.sqrt(chroma[c]);
      if (chroma[c] > chromaMax) chromaMax = chroma[c];
    }
    let chordDiff = 0;
    for (let c = 0; c < 12; c++) {
      chroma[c] /= chromaMax;
      const d = chroma[c] - prevChroma[c];
      if (d > 0) chordDiff += d;
      prevChroma[c] = chroma[c];
    }
    rawChordFlux[f] = chordDiff;
    rawChromas[f] = chroma;

    const spec32 = new Float32Array(32);
    for (let k = 0; k < 32; k++) {
      const a = logBins[k];
      const b = logBins[k + 1];
      let peak = 0;
      for (let bin = a; bin <= b; bin++) {
        if (mag[bin] > peak) peak = mag[bin];
      }
      spec32[k] = Math.log1p(peak * 40);
    }
    rawSpectra[f] = spec32;
  }

  const pRms = percentile95(rawRms);
  const pSub = percentile95(rawSub);
  const pBass = percentile95(rawBass);
  const pLowMid = percentile95(rawLowMid);
  const pMid = percentile95(rawMid);
  const pHighMid = percentile95(rawHighMid);
  const pTreble = percentile95(rawTreble);
  const pVocal = percentile95(rawVocal);
  const pFlux = percentile95(rawFlux);
  const pKick = percentile95(rawKickFlux);
  const pSnare = percentile95(rawSnareFlux);
  const pChord = percentile95(rawChordFlux);

  const specAll = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    let m = 0;
    const sp = rawSpectra[f];
    for (let k = 0; k < 32; k++) {
      if (sp[k] > m) m = sp[k];
    }
    specAll[f] = m;
  }
  const pSpec = percentile95(specAll);

  const normFlux = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    normFlux[f] = clamp01(rawFlux[f] / pFlux);
  }
  const bpm = estimateBpm(normFlux, ANALYSIS_FPS, duration);
  const beatDur = 60 / bpm;

  const frames: AudioFrame[] = new Array(numFrames);
  const winHalf = 10;
  const cooldownFrames = 10;
  let lastOnsetFrame = -100;
  let lastKickFrame = -100;
  let lastSnareFrame = -100;
  let smoothEnergy = 0;
  let smoothHarmonic = 0;
  let smoothPercussive = 0;
  let harmonicShiftAcc = 0;
  let onsetDecay = 0;
  let kickDecay = 0;
  let snareDecay = 0;

  let seedHash = Math.round(duration * 1000) ^ (bpm << 8);

  for (let f = 0; f < numFrames; f++) {
    const time = f / ANALYSIS_FPS;
    const rms = clamp01(rawRms[f] / pRms);
    const subBass = clamp01(rawSub[f] / pSub);
    const bass = clamp01(rawBass[f] / pBass);
    const lowMid = clamp01(rawLowMid[f] / pLowMid);
    const mid = clamp01(rawMid[f] / pMid);
    const highMid = clamp01(rawHighMid[f] / pHighMid);
    const treble = clamp01(rawTreble[f] / pTreble);
    const vocal = clamp01(rawVocal[f] / pVocal);

    const energy = clamp01(
      rms * 0.4 + bass * 0.22 + vocal * 0.24 + treble * 0.14,
    );
    smoothEnergy =
      energy > smoothEnergy
        ? smoothEnergy * 0.65 + energy * 0.35
        : smoothEnergy * 0.92 + energy * 0.08;

    const tonalLevel = clamp01((vocal * 0.6 + lowMid * 0.4) * (1 - rawFlatness[f] * 0.5));
    smoothHarmonic =
      tonalLevel > smoothHarmonic
        ? smoothHarmonic * 0.78 + tonalLevel * 0.22
        : smoothHarmonic * 0.95 + tonalLevel * 0.05;

    const rawP = clamp01(rawFlux[f] / pFlux);
    smoothPercussive =
      rawP > smoothPercussive
        ? smoothPercussive * 0.35 + rawP * 0.65
        : smoothPercussive * 0.8 + rawP * 0.2;

    const chordChange = clamp01(rawChordFlux[f] / pChord);
    harmonicShiftAcc += 0.008 + chordChange * 0.045;

    const w0 = Math.max(0, f - winHalf);
    const w1 = Math.min(numFrames - 1, f + winHalf);
    let mFlux = 0;
    let mKick = 0;
    let mSnare = 0;
    const count = w1 - w0 + 1;
    for (let j = w0; j <= w1; j++) {
      mFlux += rawFlux[j] / pFlux;
      mKick += rawKickFlux[j] / pKick;
      mSnare += rawSnareFlux[j] / pSnare;
    }
    mFlux /= count;
    mKick /= count;
    mSnare /= count;

    const cFlux = rawFlux[f] / pFlux;
    const cKick = rawKickFlux[f] / pKick;
    const cSnare = rawSnareFlux[f] / pSnare;

    const isOnset =
      cFlux > mFlux * 1.44 + 0.11 &&
      f - lastOnsetFrame >= cooldownFrames &&
      energy > 0.05;
    if (isOnset) {
      lastOnsetFrame = f;
      onsetDecay = 1;
    } else {
      onsetDecay *= 0.85;
    }

    const isKick =
      cKick > mKick * 1.48 + 0.13 &&
      f - lastKickFrame >= cooldownFrames &&
      subBass + bass > 0.2;
    if (isKick) {
      lastKickFrame = f;
      kickDecay = 1;
    } else {
      kickDecay *= 0.83;
    }

    const isSnare =
      cSnare > mSnare * 1.5 + 0.13 &&
      f - lastSnareFrame >= cooldownFrames &&
      highMid + treble > 0.16;
    if (isSnare) {
      lastSnareFrame = f;
      snareDecay = 1;
    } else {
      snareDecay *= 0.84;
    }

    const totalBeats = time / beatDur;
    const beatIndex = Math.floor(totalBeats);
    const beatPhase = totalBeats - beatIndex;
    const barIndex = Math.floor(beatIndex / 4);

    const spec = rawSpectra[f];
    for (let k = 0; k < 32; k++) {
      spec[k] = clamp01(spec[k] / pSpec);
    }

    if (f % 31 === 0) {
      seedHash = (seedHash * 1664525 + Math.round(energy * 10000) + 1013904223) | 0;
    }

    frames[f] = {
      time,
      rms,
      energy,
      energySmooth: clamp01(smoothEnergy),
      subBass,
      bass,
      lowMid,
      mid,
      highMid,
      treble,
      vocal,
      harmonic: clamp01(smoothHarmonic),
      percussive: clamp01(smoothPercussive),
      harmonicShift: harmonicShiftAcc,
      flux: clamp01(cFlux),
      centroid: clamp01(rawCentroid[f] / Math.max(1000, sampleRate * 0.35)),
      flatness: rawFlatness[f],
      isOnset,
      onsetStrength: clamp01(onsetDecay),
      isKick,
      kickStrength: clamp01(kickDecay),
      isSnare,
      snareStrength: clamp01(snareDecay),
      beatPhase,
      beatIndex,
      barIndex,
      sectionType: 'verse',
      spectrum32: spec,
      chroma12: rawChromas[f],
    };
  }

  const mood = classifyMood(frames, bpm);
  const sections = detectSections(frames, duration, bpm);

  let secIdx = 0;
  for (let f = 0; f < numFrames; f++) {
    const t = frames[f].time;
    while (secIdx < sections.length - 1 && t >= sections[secIdx].endTime) {
      secIdx++;
    }
    frames[f].sectionType = sections[secIdx].type;
  }

  const waveformPeaks = computeWaveformPeaks(mono, 400);

  return {
    name,
    duration,
    sampleRate,
    bpm,
    mood,
    seed: (seedHash >>> 0) || 1337,
    fps: ANALYSIS_FPS,
    frames,
    waveformPeaks,
    sections,
    audioBuffer,
  };
}

/**
 * Samples an AnalyzedTrack deterministically at any timestamp `time` (seconds),
 * linearly interpolating scalar features, spectrum32, and chroma12 between frames.
 */
export function sampleTrackAt(track: AnalyzedTrack, time: number): AudioFrame {
  const frames = track.frames;
  if (frames.length === 0) {
    return {
      time: 0,
      rms: 0,
      energy: 0,
      energySmooth: 0,
      subBass: 0,
      bass: 0,
      lowMid: 0,
      mid: 0,
      highMid: 0,
      treble: 0,
      vocal: 0,
      harmonic: 0,
      percussive: 0,
      harmonicShift: 0,
      flux: 0,
      centroid: 0,
      flatness: 0,
      isOnset: false,
      onsetStrength: 0,
      isKick: false,
      kickStrength: 0,
      isSnare: false,
      snareStrength: 0,
      beatPhase: 0,
      beatIndex: 0,
      barIndex: 0,
      sectionType: 'intro',
      spectrum32: new Float32Array(32),
      chroma12: new Float32Array(12),
    };
  }

  const clampedTime = Math.max(0, Math.min(track.duration, time));
  const exactIdx = clampedTime * track.fps;
  const i0 = Math.min(frames.length - 1, Math.max(0, Math.floor(exactIdx)));
  const i1 = Math.min(frames.length - 1, i0 + 1);
  const alpha = exactIdx - i0;

  if (i0 === i1 || alpha <= 0.001) {
    return frames[i0];
  }

  const a = frames[i0];
  const b = frames[i1];
  const lerp = (x: number, y: number) => x + (y - x) * alpha;

  const specOut = new Float32Array(32);
  for (let k = 0; k < 32; k++) {
    specOut[k] = lerp(a.spectrum32[k], b.spectrum32[k]);
  }

  const chromaOut = new Float32Array(12);
  for (let k = 0; k < 12; k++) {
    chromaOut[k] = lerp(a.chroma12[k], b.chroma12[k]);
  }

  const beatDur = 60 / track.bpm;
  const totalBeats = clampedTime / beatDur;
  const beatIndex = Math.floor(totalBeats);

  return {
    time: clampedTime,
    rms: lerp(a.rms, b.rms),
    energy: lerp(a.energy, b.energy),
    energySmooth: lerp(a.energySmooth, b.energySmooth),
    subBass: lerp(a.subBass, b.subBass),
    bass: lerp(a.bass, b.bass),
    lowMid: lerp(a.lowMid, b.lowMid),
    mid: lerp(a.mid, b.mid),
    highMid: lerp(a.highMid, b.highMid),
    treble: lerp(a.treble, b.treble),
    vocal: lerp(a.vocal, b.vocal),
    harmonic: lerp(a.harmonic, b.harmonic),
    percussive: lerp(a.percussive, b.percussive),
    harmonicShift: lerp(a.harmonicShift, b.harmonicShift),
    flux: lerp(a.flux, b.flux),
    centroid: lerp(a.centroid, b.centroid),
    flatness: lerp(a.flatness, b.flatness),
    isOnset: a.isOnset || b.isOnset,
    onsetStrength: lerp(a.onsetStrength, b.onsetStrength),
    isKick: a.isKick || b.isKick,
    kickStrength: lerp(a.kickStrength, b.kickStrength),
    isSnare: a.isSnare || b.isSnare,
    snareStrength: lerp(a.snareStrength, b.snareStrength),
    beatPhase: totalBeats - beatIndex,
    beatIndex,
    barIndex: Math.floor(beatIndex / 4),
    sectionType: alpha < 0.5 ? a.sectionType : b.sectionType,
    spectrum32: specOut,
    chroma12: chromaOut,
  };
}
