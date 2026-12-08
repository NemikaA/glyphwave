# GlyphWave — Film-Grade 3D & ASCII Music Video Studio

Generate anime/film-grade, story-driven ASCII music videos **100% in code** (zero ML weights, zero external APIs, zero FFmpeg required).

Built by combining state-of-the-art graphics research into one real-time WebGL2 + Three.js studio:
- **3D G-Buffer Depth & Normal Silhouettes** (`IFAKA/ascii-shader` inspired) — exact foreground/background separation so arms, heads, and wings stay crisp even across a blazing sun.
- **Temporal Glyph Hysteresis ("Typist with Memory")** (`IFAKA/ascii-shader`) — two-stage WebGL2 MRT solver remembers each cell's previous glyph to eliminate `A → B → A` shimmer on moving cameras.
- **5-Tap Multi-Sample Directional Edge Voting** (`GarrettGunnell/AcerolaFX`) — votes across depth, view normals, and luminance inside every cell to pick `/`, `\`, `|`, `-`.
- **Staggered 6D Shape-Vector Matching & Contrast Exponentiation** (Alex Harri) — matches glyph geometry rather than raw brightness.
- **Dual-Tone FG/BG Cell Fitting & Layer Styles** (`Amir-Abushanab/ascii-fx` + `Codeptor/glyph`) — `Anime Split (Hero + Soft BG)`, `Pure Line Art`, `Atkinson / Bayer 8×8 Dither`, and `Unified`.
- **3D Object-Space Stipple Shading** — mid-tone dot textures anchored in 3D mesh coordinates so shading moves rigidly with the character.

---

## Three Creative Engines

### 1. Story Cinema Mode (Default)
Multi-act 3D narratives aligned to your song's emotional climax and optional lyrics:
- **Built-in Presets**: *Icarus (Sun & Fall)*, *Winner Takes It All*, *Midnight Rain Walk*, *Ocean Farewell*, and *Cosmic Odyssey*.
- **Custom 3D Hero Rig (`.glb` / `.gltf` / `.obj`)**: Import any 3D character model or Mixamo animation to star inside any story world.
- **Story Prompt & Lyrics Timing**: Type a story theme or paste plain / `[mm:ss]` LRC lyrics for synced bottom-center captions.

### 2. Media / Clip FX Mode
Upload any video (`.mp4`, `.webm`, `.mov`) or illustration/photo (`.png`, `.jpg`, `.webp`) with deterministic Ken Burns camera motion (`Slow Zoom`, `Cinematic Pan`, `Static`) stylized through the same WebGL2 ASCII cinema pipeline (`ecoay/ascii-music-video` + `tplay` inspired).

### 3. Abstract 3D Shaders Mode
8 raymarched & procedural WebGL2 shaders (`Liquid Chrome`, `Acoustic Topography`, `Celestial Silk`, `Event Horizon`, `Brutalist Cathedral`, `Glass Origami`, `Abyssal Bloom`, `Audio Monolith`) auto-choreographed by musical mood.

---

## Export & Audio DSP
- **60fps Pure-TypeScript Audio DSP**: STFT (`N = 2048`), vocal prominence (`300–3400 Hz`), harmonic sustain, 12-bin chroma, chord-shift phase, BPM estimation, and mood classification.
- **In-Browser Video Export**: Offline high-bitrate H.264 + AAC/Opus `.mp4` via WebCodecs + `mp4-muxer` (`16:9 Cinema`, `1:1`, `9:16 Reel` at `720p`/`1080p`, `30`/`60` fps), with `MediaRecorder` `.webm` fallback.

---

## Run Locally

```bash
npm install
npm run dev
```

## Run Tests & Build

```bash
npm run typecheck
npm test
npm run build
```
