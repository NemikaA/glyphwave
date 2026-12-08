/**
 * Pure-code procedural 24-second 124 BPM Synthwave/Electronic demo track
 * rendered directly into a stereo AudioBuffer (no external files required).
 *
 * Structure (12 bars @ 124 BPM -> ~23.23 seconds):
 * - Bars 0..2  (0.0s - 3.87s):  Intro (warm detuned pad + shimmering arpeggio)
 * - Bars 2..4  (3.87s - 7.74s): Buildup (rising filter + accelerating snare rolls)
 * - Bars 4..8  (7.74s - 15.48s): Drop 1 (4-on-floor kick, rolling saw bass, snare, hats, lead)
 * - Bars 8..10 (15.48s - 19.35s): Breakdown (atmospheric pad + arp)
 * - Bars 10..12(19.35s - 23.23s): Drop 2 (high-energy finale)
 */

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Deterministic pseudo-random noise for percussion
function hashNoise(idx: number): number {
  let x = (idx * 374761393 + 668265263) | 0;
  x = (x ^ (x >> 13)) * 1274126177;
  return ((x ^ (x >> 16)) >>> 0) / 2147483648 - 1;
}

export function createDemoTrack(audioCtx: BaseAudioContext): AudioBuffer {
  const sampleRate = audioCtx.sampleRate || 44100;
  const bpm = 124;
  const beatDur = 60 / bpm;
  const barDur = beatDur * 4;
  const numBars = 12;
  const duration = numBars * barDur;
  const length = Math.floor(duration * sampleRate);

  const left = new Float32Array(length);
  const right = new Float32Array(length);

  // Chord progression in A minor / F / C / G (MIDI roots)
  const chordRoots = [45, 41, 48, 43]; // A2, F2, C3, G2
  const chordNotes = [
    [57, 60, 64, 67], // Am7
    [53, 57, 60, 64], // Fmaj7
    [60, 64, 67, 71], // Cmaj7
    [55, 59, 62, 67], // G6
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

    // 1. Warm Stereo Pad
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
    // Subtle sidechain pump in drops
    const sidechain = inDrop ? Math.min(1, 0.25 + beatFrac * 1.4) : 1.0;
    padL *= (padGain / 4) * sidechain;
    padR *= (padGain / 4) * sidechain;

    // 2. Pluck Arpeggio (16th notes)
    const arpMidi = chord[sixteenth % chord.length] + (sixteenth % 8 >= 4 ? 12 : 0);
    const arpHz = midiToHz(arpMidi);
    const arpEnv = Math.exp(-sixteenthFrac * (inDrop ? 7 : 5));
    const arpSaw = ((arpHz * t) % 1) * 2 - 1;
    const arpSub = Math.sin(2 * Math.PI * arpHz * t);
    const arpSig = (arpSaw * 0.55 + arpSub * 0.45) * arpEnv * (inBuildup ? 0.18 : 0.13);

    // 3. Deep Rolling Saw Bass (drops + buildup tail)
    let bassSig = 0;
    if (inDrop || (inBuildup && bar === 3)) {
      const bassEnv = inDrop ? Math.min(1, 0.2 + beatFrac * 1.6) : (barBeat / 4);
      const saw = ((rootHz * t) % 1) * 2 - 1;
      const sub = Math.sin(2 * Math.PI * rootHz * t);
      bassSig = (saw * 0.45 + sub * 0.65) * bassEnv * (inDrop2 ? 0.36 : 0.31);
    }

    // 4. Punchy 4-on-the-floor Kick (drops + buildup pulse)
    let kickSig = 0;
    if (inDrop || (inBuildup && bar === 2)) {
      const kTime = beatFrac * beatDur;
      if (kTime < 0.22) {
        const pitch = 44 + 130 * Math.exp(-kTime * 36);
        const phase = 2 * Math.PI * (44 * kTime + (130 / 36) * (1 - Math.exp(-kTime * 36)));
        const env = Math.exp(-kTime * 15);
        kickSig = Math.sin(phase) * env * 0.68;
        // Transient click
        kickSig += Math.exp(-kTime * 220) * Math.sin(2 * Math.PI * pitch * 4 * kTime) * 0.18;
      }
    }

    // 5. Snare & Buildup Snare Roll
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

    // 6. Crisp Offbeat Hi-Hats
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

    // 7. Synthwave Lead Melody (Drops)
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

    // Master mix + gentle low-pass smoothing for analog warmth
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

    // Soft-clip limiter
    left[i] = Math.tanh((lpStateL + rawL * 0.35) * 0.92);
    right[i] = Math.tanh((lpStateR + rawR * 0.35) * 0.92);
  }

  const buffer = audioCtx.createBuffer(2, length, sampleRate);
  buffer.copyToChannel(left, 0);
  buffer.copyToChannel(right, 1);
  return buffer;
}
