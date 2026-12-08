# GlyphWave — Cinema WebGL2 ASCII Music Video Studio

Generate production-grade, audio-reactive ASCII music videos purely in code — combining **WebGL2 raymarched 3D scenes**, **Acerola directional Sobel edge strokes** (`|`, `-`, `/`, `\`), **Alex Harri 6D glyph shape-vectors** with contrast exponentiation, and **TouchDesigner-inspired optical motion feedback**.

Zero ML weights, zero external APIs, and zero FFmpeg required.

## Highlights

### 1. Cinema Multi-Pass WebGL2 ASCII Pipeline
- **Directional Edge Strokes (Acerola)**: `3×3` Sobel gradient detection maps object contours via `atan(gy, gx)` to structural ASCII strokes (`|`, `-`, `/`, `\`) instead of blurry density blocks.
- **6D Shape-Vector Matching (Alex Harri)**: Evaluates staggered `2×3` sub-cell density vectors across each glyph and applies non-linear contrast exponentiation so silhouettes stay razor-sharp in motion.
- **Optical Motion Trails & Post FX**: Ping-pong temporal feedback FBO, 2-pass separable phosphor bloom, 35mm film grain, CRT scanlines, transient chromatic split, and Swiss editorial hairline framing.

### 2. Mainstream-Music Audio DSP (`60fps`)
- Pure TypeScript STFT (`N = 2048`) extracting sub-bass/bass/mid/treble, **vocal prominence (`300–3400 Hz` tonal confidence)**, **harmonic sustain**, **12-bin pitch-class chroma (`chroma12`)**, **cumulative chord shift (`harmonicShift`)**, onset/kick/snare detection, BPM autocorrelation, and mood classification (`atmospheric`, `groove`, `cinematic`, `energetic`).
- Works expressively across R&B, pop, indie, hip-hop, rock, acoustic, and electronic tracks.

### 3. 8 Cinema 3D Scenes & 8 Editorial Themes
- **Scenes**: `Liquid Chrome`, `Acoustic Topography`, `Celestial Silk`, `Event Horizon`, `Brutalist Cathedral`, `Glass Origami`, `Abyssal Bloom`, `Audio Monolith`.
- **Themes**: `Editorial Noir` (monochrome), `Risograph Print` (archival light paper + crimson edge strokes), `Liquid Chrome`, `Midnight Velvet`, `Crimson Mirage`, `Amber Cinema`, `Acid Phosphor`, and `Cyber Neon`.

### 4. In-Browser Video Export
- **MP4 (Fast Offline)**: High-bitrate H.264 + AAC/Opus muxed cleanly in-browser via WebCodecs + `mp4-muxer` (`16:9 Cinema`, `1:1 Square`, `9:16 Reel` at `720p`/`1080p`, `30`/`60` fps).
- **WebM (Live Capture)**: Automatic `MediaRecorder` fallback when WebCodecs isn't available.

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
