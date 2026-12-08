/**
 * Pure-code procedural demo tracks rendered directly into stereo AudioBuffers:
 * 1. 'icarus-ascent' (Default): 24s dramatic cinematic arc (dawn strings -> soaring climb ->
 *    emotional zenith -> heartbreaking falling harp/piano outro).
 * 2. 'midnight-rnb': 96 BPM lush R&B / Indie-Pop groove (pairs great with Winner Takes It All).
 * 3. 'neon-synthwave': 124 BPM electronic synthwave.
 */

export type DemoTrackId = 'icarus-ascent' | 'midnight-rnb' | 'neon-synthwave';

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function hashNoise(idx: number): number {
  let x = (idx * 374761393 + 668265263) | 0;
  x = (x ^ (x >> 13)) * 1274126177;
  return ((x ^ (x >> 16)) >>> 0) / 2147483648 - 1;
}

function synthesizeIcarusAscent(audioCtx: BaseAudioContext): AudioBuffer {
  const sampleRate = audioCtx.sampleRate || 44100;
  const duration = 24.0;
  const length = Math.floor(duration * sampleRate);

  const left = new Float32Array(length);
  const right = new Float32Array(length);

  // Cinematic D minor -> Bb -> C -> Am -> Dm dramatic progression
  const roots = [38, 34, 36, 33, 38, 41, 36, 38]; // D2..
  const chords = [
    [50, 57, 60, 65], // Dm7
    [46, 53, 57, 62], // Bbmaj7
    [48, 55, 60, 64], // C
    [45, 52, 57, 60], // Am
    [50, 57, 62, 65], // Dm (climb)
    [53, 57, 60, 69], // Fmaj7 (zenith)
    [48, 55, 60, 64], // C (peak)
    [50, 57, 60, 64], // Dm9 (fall/resolution)
  ];
  const heroTheme = [62, 65, 69, 67, 65, 64, 62, 60, 69, 72, 74, 72, 69, 67, 65, 62];

  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const prog = t / duration; // 0..1

    // 4 Cinematic Acts:
    // 0..5.5s: Dawn setup
    // 5.5..11.5s: Soaring ascent
    // 11.5..17.5s: Sun climax zenith
    // 17.5..24.0s: Falling harp/piano aftermath
    const bar = Math.min(7, Math.floor((t / duration) * 8));
    const chord = chords[bar];
    const rootHz = midiToHz(roots[bar]);

    const swell =
      t < 5.5
        ? 0.25 + (t / 5.5) * 0.28
        : t < 11.5
          ? 0.53 + ((t - 5.5) / 6.0) * 0.35
          : t < 17.5
            ? 0.95
            : Math.max(0.18, 0.85 * (1 - (t - 17.5) / 6.5));

    // 1. Lush Cinematic Strings Ensemble
    let strL = 0;
    let strR = 0;
    for (let n = 0; n < chord.length; n++) {
      const f = midiToHz(chord[n]);
      const v1 = Math.sin(2 * Math.PI * f * 0.997 * t);
      const v2 = Math.sin(2 * Math.PI * f * 1.003 * t);
      const oct = Math.sin(2 * Math.PI * f * 2 * t) * (t > 10 && t < 18 ? 0.32 : 0.14);
      if (n % 2 === 0) {
        strL += v1 + oct;
        strR += v2 + oct;
      } else {
        strL += v2 + oct;
        strR += v1 + oct;
      }
    }
    strL *= (0.14 + swell * 0.12) / 4;
    strR *= (0.14 + swell * 0.12) / 4;

    // 2. Deep Sub Cello / Bass Pedal
    const bassSig =
      (Math.sin(2 * Math.PI * rootHz * t) * 0.75 +
        Math.sin(2 * Math.PI * rootHz * 2 * t) * 0.25) *
      (0.12 + swell * 0.24);

    // 3. Expressive Piano / Harp Arpeggio (strongest in intro & falling outro)
    const arpStep = Math.floor(t * 4);
    const arpFrac = (t * 4) % 1;
    const arpIdx = t > 17.5 ? 3 - (arpStep % 4) : arpStep % 4; // Descending notes during fall!
    const arpMidi = chord[arpIdx] + (t > 11.5 && t < 17.5 ? 12 : 0);
    const arpHz = midiToHz(arpMidi);
    const arpEnv = Math.exp(-arpFrac * 3.6) * Math.min(1, arpFrac * 24);
    const arpSig =
      (Math.sin(2 * Math.PI * arpHz * t) * 0.72 +
        Math.sin(2 * Math.PI * arpHz * 2 * t) * 0.22) *
      arpEnv *
      (t > 17.5 ? 0.26 : 0.18);

    // 4. Soaring Vocal-Register Melody (Ascent + Climax)
    let melodySig = 0;
    if (t >= 5.0 && t <= 19.0) {
      const mStep = Math.floor((t - 5.0) * 1.333);
      const mFrac = ((t - 5.0) * 1.333) % 1;
      const mHz = midiToHz(heroTheme[mStep % heroTheme.length] + (t > 11.5 ? 12 : 0));
      const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5.2 * t);
      const mEnv = Math.sin(Math.PI * Math.min(1, mFrac * 1.04)) * (t > 11.5 && t < 17.5 ? 0.28 : 0.19);
      melodySig =
        (Math.sin(2 * Math.PI * mHz * vib * t) * 0.68 +
          Math.sin(2 * Math.PI * mHz * 2 * vib * t) * 0.24) *
        mEnv;
    }

    // 5. Taiko / Orchestral Tom Pulses during Ascent & Climax (sparse, dramatic)
    let drumSig = 0;
    if (t >= 6.0 && t <= 17.5) {
      const pulseDur = 0.75;
      const pTime = t % pulseDur;
      if (pTime < 0.34) {
        const phase = 2 * Math.PI * (45 * pTime + (85 / 22) * (1 - Math.exp(-pTime * 22)));
        const body = Math.sin(phase) * Math.exp(-pTime * 9.5);
        const air = hashNoise(i) * Math.exp(-pTime * 28) * 0.12;
        drumSig = (body + air) * (t > 11.5 ? 0.44 : 0.26);
      }
    }

    const fadeIn = Math.min(1, t / 0.6);
    const fadeOut = Math.min(1, (duration - t) / 1.4);
    const env = fadeIn * fadeOut;

    const rawL = (strL + bassSig + arpSig * 1.08 + melodySig * 1.04 + drumSig) * env;
    const rawR = (strR + bassSig + arpSig * 0.92 + melodySig * 0.96 + drumSig) * env;

    const cutoff = 0.24 + swell * 0.46 + prog * 0.05;
    lpL += (rawL - lpL) * cutoff;
    lpR += (rawR - lpR) * cutoff;

    left[i] = Math.tanh((lpL + rawL * 0.3) * 0.96);
    right[i] = Math.tanh((lpR + rawR * 0.3) * 0.96);
  }

  const buffer = audioCtx.createBuffer(2, length, sampleRate);
  buffer.copyToChannel(left, 0);
  buffer.copyToChannel(right, 1);
  return buffer;
}

function synthesizeMidnightRnb(audioCtx: BaseAudioContext): AudioBuffer {
  const sampleRate = audioCtx.sampleRate || 44100;
  const bpm = 96;
  const beatDur = 60 / bpm;
  const barDur = beatDur * 4;
  const numBars = 9;
  const duration = numBars * barDur;
  const length = Math.floor(duration * sampleRate);

  const left = new Float32Array(length);
  const right = new Float32Array(length);

  const bassRoots = [41, 40, 38, 36];
  const chords = [
    [53, 57, 60, 64, 67],
    [52, 55, 59, 62, 67],
    [50, 53, 57, 60, 64],
    [48, 52, 55, 59, 62],
  ];
  const vocalMelody = [72, 74, 76, 74, 72, 69, 71, 72, 76, 79, 76, 74, 72, 69, 67, 69];

  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const totalBeats = t / beatDur;
    const bar = Math.floor(totalBeats / 4);
    const barBeat = totalBeats % 4;
    const beatFrac = totalBeats % 1;
    const eighth = Math.floor(totalBeats * 2);
    const sixteenth = Math.floor(totalBeats * 4);
    const sixteenthFrac = (totalBeats * 4) % 1;

    const chordIdx = bar % 4;
    const chord = chords[chordIdx];
    const bassHz = midiToHz(bassRoots[chordIdx]);

    const inIntro = bar < 2;
    const inVerse = bar >= 2 && bar < 4;
    const inChorus = bar >= 4 && bar < 7;
    const inBridge = bar >= 7;

    const barFrac = barBeat / 4;
    const chordHit = barFrac < 0.5 ? barFrac * 2 : (barFrac - 0.5) * 2;
    const rhodesEnv = Math.exp(-chordHit * 2.2) * Math.min(1, chordHit * 28);
    const tremolo = 0.85 + 0.15 * Math.sin(2 * Math.PI * 3.8 * t);
    let keysL = 0;
    let keysR = 0;
    for (let n = 0; n < chord.length; n++) {
      const f = midiToHz(chord[n]);
      const fund = Math.sin(2 * Math.PI * f * t);
      const tine = Math.sin(2 * Math.PI * f * 4 * t) * Math.exp(-chordHit * 18) * 0.22;
      const body = fund + Math.sin(2 * Math.PI * f * 2 * t) * 0.16 + tine;
      if (n % 2 === 0) keysL += body;
      else keysR += body;
    }
    const keysGain = (inChorus ? 0.24 : 0.2) * rhodesEnv * tremolo;
    keysL = (keysL * 0.7 + keysR * 0.3) * keysGain;
    keysR = (keysR * 0.7 + keysL * 0.3) * keysGain;

    let subSig = 0;
    if (!inIntro) {
      const syncStep = sixteenth % 16;
      const hitBass = syncStep === 0 || syncStep === 6 || syncStep === 10;
      const bEnv = hitBass ? Math.min(1, sixteenthFrac * 12) : 0.72;
      const subTone =
        Math.sin(2 * Math.PI * bassHz * t) * 0.78 +
        Math.sin(2 * Math.PI * bassHz * 2 * t) * 0.24;
      subSig = subTone * bEnv * (inChorus ? 0.34 : 0.26);
    }

    let leadSig = 0;
    if (inVerse || inChorus || inBridge) {
      const noteIdx = eighth % vocalMelody.length;
      const noteFrac = (totalBeats * 2) % 1;
      const vibrato = 1 + 0.0045 * Math.sin(2 * Math.PI * 5.6 * t);
      const leadHz = midiToHz(vocalMelody[noteIdx] + (inChorus ? 12 : 0)) * vibrato;
      const lEnv = Math.sin(Math.PI * Math.min(1, noteFrac * 1.05)) * (inChorus ? 0.22 : 0.15);
      const tri = 2 * Math.abs(2 * ((leadHz * t) % 1) - 1) - 1;
      const harm = Math.sin(2 * Math.PI * leadHz * t) * 0.6 + Math.sin(2 * Math.PI * leadHz * 2 * t) * 0.25;
      leadSig = (tri * 0.38 + harm * 0.62) * lEnv;
    }

    let kickSig = 0;
    const kickTrigger =
      Math.floor(barBeat) === 0 ||
      sixteenth % 16 === 6 ||
      (inChorus && sixteenth % 16 === 10);
    if (!inIntro && kickTrigger) {
      const kTime = sixteenthFrac * (beatDur / 4);
      if (kTime < 0.24) {
        const phase = 2 * Math.PI * (42 * kTime + (95 / 32) * (1 - Math.exp(-kTime * 32)));
        kickSig = Math.sin(phase) * Math.exp(-kTime * 13) * 0.56;
      }
    }

    let snareSig = 0;
    const onBackbeat = Math.floor(barBeat) === 1 || Math.floor(barBeat) === 3;
    if (!inIntro && onBackbeat) {
      const sTime = beatFrac * beatDur;
      if (sTime < 0.16) {
        const snap = Math.sin(2 * Math.PI * 240 * sTime) * Math.exp(-sTime * 42);
        const brush = hashNoise(i) * Math.exp(-sTime * 26);
        snareSig = (snap * 0.48 + brush * 0.52) * (inChorus ? 0.36 : 0.28);
      }
    }

    let hatSig = 0;
    if (!inIntro || bar === 1) {
      const hTime = sixteenthFrac * (beatDur / 4);
      if (hTime < 0.045) {
        const hp = hashNoise(i) - hashNoise(i - 1) * 0.85;
        const accent = sixteenth % 2 === 0 ? 0.11 : 0.06;
        hatSig = hp * Math.exp(-hTime * 72) * accent;
      }
    }

    const fadeIn = Math.min(1, t / 0.35);
    const fadeOut = Math.min(1, (duration - t) / 0.9);
    const masterEnv = fadeIn * fadeOut;

    const rawL = (keysL + subSig + leadSig * 1.05 + kickSig + snareSig + hatSig * 0.9) * masterEnv;
    const rawR = (keysR + subSig + leadSig * 0.95 + kickSig + snareSig + hatSig * 1.1) * masterEnv;

    const cutoff = inChorus ? 0.65 : 0.42;
    lpL += (rawL - lpL) * cutoff;
    lpR += (rawR - lpR) * cutoff;

    left[i] = Math.tanh((lpL + rawL * 0.28) * 0.95);
    right[i] = Math.tanh((lpR + rawR * 0.28) * 0.95);
  }

  const buffer = audioCtx.createBuffer(2, length, sampleRate);
  buffer.copyToChannel(left, 0);
  buffer.copyToChannel(right, 1);
  return buffer;
}

function synthesizeNeonSynthwave(audioCtx: BaseAudioContext): AudioBuffer {
  const sampleRate = audioCtx.sampleRate || 44100;
  const bpm = 124;
  const beatDur = 60 / bpm;
  const barDur = beatDur * 4;
  const numBars = 12;
  const duration = numBars * barDur;
  const length = Math.floor(duration * sampleRate);

  const left = new Float32Array(length);
  const right = new Float32Array(length);

  const chordRoots = [45, 41, 48, 43];
  const chordNotes = [
    [57, 60, 64, 67],
    [53, 57, 60, 64],
    [60, 64, 67, 71],
    [55, 59, 62, 67],
  ];
  const leadPattern = [69, 72, 76, 74, 72, 71, 69, 67];

  let lpStateL = 0;
  let lpStateR = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const totalBeats = t / beatDur;
    const bar = Math.floor(totalBeats / 4);
    const barBeat = totalBeats % 4;
    const beatFrac = totalBeats % 1;
    const sixteenth = Math.floor(totalBeats * 4);
    const sixteenthFrac = (totalBeats * 4) % 1;

    const chordIdx = bar % 4;
    const chord = chordNotes[chordIdx];
    const rootHz = midiToHz(chordRoots[chordIdx] - 12);

    const inIntro = bar < 2;
    const inBuildup = bar >= 2 && bar < 4;
    const inDrop1 = bar >= 4 && bar < 8;
    const inBreakdown = bar >= 8 && bar < 10;
    const inDrop2 = bar >= 10;
    const inDrop = inDrop1 || inDrop2;

    let padL = 0;
    let padR = 0;
    for (let n = 0; n < chord.length; n++) {
      const freq = midiToHz(chord[n]);
      const p1 = Math.sin(2 * Math.PI * freq * 0.996 * t);
      const p2 = Math.sin(2 * Math.PI * freq * 1.004 * t);
      const p3 = Math.sin(2 * Math.PI * freq * 0.5 * t) * 0.4;
      if (n % 2 === 0) {
        padL += p1 + p3;
        padR += p2 + p3;
      } else {
        padL += p2 + p3;
        padR += p1 + p3;
      }
    }
    const padGain = inDrop ? 0.14 : inBreakdown ? 0.2 : 0.18;
    const sidechain = inDrop ? Math.min(1, 0.25 + beatFrac * 1.4) : 1.0;
    padL *= (padGain / 4) * sidechain;
    padR *= (padGain / 4) * sidechain;

    const arpMidi = chord[sixteenth % chord.length] + (sixteenth % 8 >= 4 ? 12 : 0);
    const arpHz = midiToHz(arpMidi);
    const arpEnv = Math.exp(-sixteenthFrac * (inDrop ? 7 : 5));
    const arpSaw = ((arpHz * t) % 1) * 2 - 1;
    const arpSub = Math.sin(2 * Math.PI * arpHz * t);
    const arpSig = (arpSaw * 0.55 + arpSub * 0.45) * arpEnv * (inBuildup ? 0.18 : 0.13);

    let bassSig = 0;
    if (inDrop || (inBuildup && bar === 3)) {
      const bassEnv = inDrop ? Math.min(1, 0.2 + beatFrac * 1.6) : barBeat / 4;
      const saw = ((rootHz * t) % 1) * 2 - 1;
      const sub = Math.sin(2 * Math.PI * rootHz * t);
      bassSig = (saw * 0.45 + sub * 0.65) * bassEnv * (inDrop2 ? 0.36 : 0.31);
    }

    let kickSig = 0;
    if (inDrop || (inBuildup && bar === 2)) {
      const kTime = beatFrac * beatDur;
      if (kTime < 0.22) {
        const pitch = 44 + 130 * Math.exp(-kTime * 36);
        const phase = 2 * Math.PI * (44 * kTime + (130 / 36) * (1 - Math.exp(-kTime * 36)));
        const env = Math.exp(-kTime * 15);
        kickSig = Math.sin(phase) * env * 0.68;
        kickSig += Math.exp(-kTime * 220) * Math.sin(2 * Math.PI * pitch * 4 * kTime) * 0.18;
      }
    }

    let snareSig = 0;
    const snareHitBeat = Math.floor(barBeat) === 1 || Math.floor(barBeat) === 3;
    if (inDrop && snareHitBeat) {
      const sTime = beatFrac * beatDur;
      if (sTime < 0.18) {
        const body = Math.sin(2 * Math.PI * (190 - sTime * 350) * sTime) * Math.exp(-sTime * 28);
        const noise = hashNoise(i) * Math.exp(-sTime * 22);
        snareSig = (body * 0.45 + noise * 0.55) * 0.42;
      }
    } else if (inBuildup) {
      const rollRate = bar === 2 ? 2 : barBeat < 2 ? 4 : 8;
      const rollFrac = (totalBeats * rollRate) % 1;
      const rTime = (rollFrac * beatDur) / rollRate;
      const buildProg = (bar - 2 + barBeat / 4) / 2;
      if (rTime < 0.09) {
        const noise = hashNoise(i) * Math.exp(-rTime * 35);
        const tone = Math.sin(2 * Math.PI * (200 + buildProg * 140) * rTime) * Math.exp(-rTime * 40);
        snareSig = (noise * 0.7 + tone * 0.3) * (0.14 + buildProg * 0.38);
      }
    }

    let hatSig = 0;
    if (inDrop || (inBreakdown && sixteenth % 2 === 1)) {
      const isOffbeat = sixteenth % 4 === 2;
      const hTime = sixteenthFrac * (beatDur / 4);
      if (hTime < 0.06) {
        const hp = hashNoise(i) - hashNoise(i - 1) * 0.85;
        const decay = isOffbeat ? 38 : 85;
        hatSig = hp * Math.exp(-hTime * decay) * (isOffbeat ? 0.17 : 0.08);
      }
    }

    let leadSig = 0;
    if (inDrop) {
      const step = Math.floor(totalBeats * 2);
      const stepFrac = (totalBeats * 2) % 1;
      const leadMidi = leadPattern[step % leadPattern.length] + (inDrop2 ? 12 : 0);
      const leadHz = midiToHz(leadMidi);
      const lEnv = Math.exp(-stepFrac * 3.5) * Math.min(1, stepFrac * 18);
      const sq = Math.sin(2 * Math.PI * leadHz * t) > 0 ? 0.6 : -0.6;
      const saw = ((leadHz * 1.003 * t) % 1) * 2 - 1;
      leadSig = (sq * 0.5 + saw * 0.5) * lEnv * (inDrop2 ? 0.17 : 0.14);
    }

    const fadeIn = Math.min(1, t / 0.25);
    const fadeOut = Math.min(1, (duration - t) / 0.6);
    const masterEnv = fadeIn * fadeOut;

    const rawL =
      (padL + arpSig * 1.05 + bassSig + kickSig + snareSig + hatSig * 0.9 + leadSig * 1.1) *
      masterEnv;
    const rawR =
      (padR + arpSig * 0.95 + bassSig + kickSig + snareSig + hatSig * 1.1 + leadSig * 0.9) *
      masterEnv;

    const cutoff = inIntro ? 0.22 : inBuildup ? 0.18 + ((bar - 2 + barBeat / 4) / 2) * 0.55 : 0.72;
    lpStateL += (rawL - lpStateL) * cutoff;
    lpStateR += (rawR - lpStateR) * cutoff;

    left[i] = Math.tanh((lpStateL + rawL * 0.35) * 0.92);
    right[i] = Math.tanh((lpStateR + rawR * 0.35) * 0.92);
  }

  const buffer = audioCtx.createBuffer(2, length, sampleRate);
  buffer.copyToChannel(left, 0);
  buffer.copyToChannel(right, 1);
  return buffer;
}

export function createDemoTrack(
  audioCtx: BaseAudioContext,
  id: DemoTrackId = 'icarus-ascent',
): AudioBuffer {
  if (id === 'neon-synthwave') {
    return synthesizeNeonSynthwave(audioCtx);
  }
  if (id === 'midnight-rnb') {
    return synthesizeMidnightRnb(audioCtx);
  }
  return synthesizeIcarusAscent(audioCtx);
}
