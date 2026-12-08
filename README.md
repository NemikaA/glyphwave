# GlyphWave — 3D Narrative Story Cinema ASCII Studio

Generate story-driven, audio-reactive ASCII music videos purely in code — combining **procedural 3D articulated characters & worlds (Three.js)**, **WebGL2 Acerola directional Sobel edge strokes** (`|`, `-`, `/`, `\`), **Alex Harri 6D glyph shape-vectors** with contrast exponentiation, and **TouchDesigner-inspired optical motion feedback**.

Zero ML weights, zero external APIs, and zero FFmpeg required.

## Two Creative Modes

### 1. Story Cinema Mode (Default)
Depicts multi-act cinematic stories timed to a song's emotional climax and lyrics rather than simple beat-bouncing:
- **Story Presets**:
  - **Icarus (Sun & Fall)**: Winged 3D figure rising above clouds toward a colossal sun, reaching out, and falling in slow motion as feathers drift down.
  - **Winner Takes It All**: Walking past another figure, climbing monumental illuminated stairs, raising arms in triumph at the summit, and standing alone in pullback.
  - **Midnight Rain Walk**, **Ocean Farewell**, and **Cosmic Odyssey**.
- **Story Prompt & Optional Lyrics**: Type a song/story theme or paste lyrics (plain lines or `[mm:ss]` LRC timestamps) to script acts and render bottom-center captions.

### 2. Abstract 3D Shaders Mode
8 raymarched & procedural WebGL2 scenes (`Liquid Chrome`, `Acoustic Topography`, `Celestial Silk`, `Event Horizon`, `Brutalist Cathedral`, `Glass Origami`, `Abyssal Bloom`, `Audio Monolith`) auto-choreographed by musical mood and structure.

## Rendering & Audio Stack
- **GPU ASCII Pipeline**: `3×3` Sobel edge stroke detection (`|`, `-`, `/`, `\`), staggered `2×3` 6D shape-vector matching, non-linear contrast enhancement, ping-pong optical motion trails, separable bloom, 35mm film grain, and 8 themes (including inverted **Risograph Print** light paper).
- **Mainstream-Music DSP (`60fps`)**: STFT analysis extracting sub-bass/bass/mid/treble, vocal prominence (`300–3400 Hz`), harmonic sustain, 12-bin pitch-class chroma, chord shift phase, BPM estimation, and mood classification.
- **In-Browser Export**: Offline high-bitrate H.264 + AAC/Opus `.mp4` via WebCodecs + `mp4-muxer` (`16:9 Cinema`, `1:1`, `9:16 Reel` at `720p`/`1080p`, `30`/`60` fps), with `MediaRecorder` `.webm` fallback.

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
