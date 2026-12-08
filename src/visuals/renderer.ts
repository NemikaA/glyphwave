import type { AudioFrame } from '../audio/types.ts';
import type { AsciiGrid } from './grid.ts';
import {
  CHARSETS,
  EXTRA_GLYPHS,
  THEMES,
  sampleThemeLut,
  type CharsetId,
  type ThemeId,
} from './themes.ts';

export interface RenderOptions {
  themeId: ThemeId;
  charsetId: CharsetId;
  glow: number; // 0..1
  scanlines: boolean;
  glitch: boolean;
  showHud: boolean;
  trackName?: string;
  bpm?: number;
  sceneName?: string;
}

const COLOR_LEVELS = 32;

export class AsciiCanvasRenderer {
  private atlasCanvas: HTMLCanvasElement;
  private atlasCtx: CanvasRenderingContext2D;
  private baseCanvas: HTMLCanvasElement;
  private baseCtx: CanvasRenderingContext2D;
  private glowCanvas: HTMLCanvasElement;
  private glowCtx: CanvasRenderingContext2D;

  private cachedThemeId: ThemeId | null = null;
  private cachedCharsetId: CharsetId | null = null;
  private cachedCellW = 0;
  private cachedCellH = 0;

  private rampChars: string[] = [];
  private totalGlyphs = 0;

  constructor() {
    this.atlasCanvas = document.createElement('canvas');
    this.atlasCtx = this.atlasCanvas.getContext('2d')!;
    this.baseCanvas = document.createElement('canvas');
    this.baseCtx = this.baseCanvas.getContext('2d')!;
    this.glowCanvas = document.createElement('canvas');
    this.glowCtx = this.glowCanvas.getContext('2d')!;
  }

  private ensureAtlas(
    themeId: ThemeId,
    charsetId: CharsetId,
    cellW: number,
    cellH: number,
  ): void {
    if (
      this.cachedThemeId === themeId &&
      this.cachedCharsetId === charsetId &&
      this.cachedCellW === cellW &&
      this.cachedCellH === cellH
    ) {
      return;
    }

    const theme = THEMES[themeId];
    const charset = CHARSETS[charsetId];
    const ramp = charset.ramp;
    const extra = EXTRA_GLYPHS;
    this.rampChars = Array.from(ramp);
    const extraChars = Array.from(extra);
    const allGlyphs = [...this.rampChars, ...extraChars];
    this.totalGlyphs = allGlyphs.length;

    const atlasW = Math.max(1, allGlyphs.length * cellW);
    const atlasH = Math.max(1, COLOR_LEVELS * cellH);
    this.atlasCanvas.width = atlasW;
    this.atlasCanvas.height = atlasH;

    const ctx = this.atlasCtx;
    ctx.clearRect(0, 0, atlasW, atlasH);
    const fontSize = Math.max(6, Math.round(cellH * 0.86));
    ctx.font = `700 ${fontSize}px "JetBrains Mono", "Cascadia Mono", "Fira Code", Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lut = sampleThemeLut(theme, COLOR_LEVELS);

    for (let row = 0; row < COLOR_LEVELS; row++) {
      const [r, g, b] = lut[row];
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      const cy = row * cellH + cellH * 0.54;
      for (let col = 0; col < allGlyphs.length; col++) {
        const ch = allGlyphs[col];
        if (ch === ' ') continue;
        const cx = col * cellW + cellW * 0.5;
        ctx.fillText(ch, cx, cy);
      }
    }

    this.cachedThemeId = themeId;
    this.cachedCharsetId = charsetId;
    this.cachedCellW = cellW;
    this.cachedCellH = cellH;
  }

  public render(
    targetCtx: CanvasRenderingContext2D,
    width: number,
    height: number,
    grid: AsciiGrid,
    frame: AudioFrame,
    options: RenderOptions,
  ): void {
    const theme = THEMES[options.themeId];

    // Integer cell sizing centered inside target canvas
    const cellW = Math.max(4, Math.floor(width / grid.cols));
    const cellH = Math.max(6, Math.floor(height / grid.rows));
    this.ensureAtlas(options.themeId, options.charsetId, cellW, cellH);

    if (this.baseCanvas.width !== width || this.baseCanvas.height !== height) {
      this.baseCanvas.width = width;
      this.baseCanvas.height = height;
    }

    const bCtx = this.baseCtx;
    bCtx.fillStyle = theme.bgHex;
    bCtx.fillRect(0, 0, width, height);

    const gridW = grid.cols * cellW;
    const gridH = grid.rows * cellH;
    const offsetX = Math.floor((width - gridW) * 0.5);
    const offsetY = Math.floor((height - gridH) * 0.5);

    const rampLen = this.rampChars.length;
    const rampMax = Math.max(1, rampLen - 1);
    const colorMax = COLOR_LEVELS - 1;

    // Optional snare horizontal glitch tear
    const glitchActive = options.glitch && frame.snareStrength > 0.45;
    const glitchSeed = Math.floor(frame.time * 40);

    for (let y = 0; y < grid.rows; y++) {
      let rowShiftPx = 0;
      if (glitchActive) {
        const h = ((y * 131 + glitchSeed * 97) % 100) / 100;
        if (h > 0.84) {
          rowShiftPx = Math.round(((h - 0.92) * 120) * frame.snareStrength);
        }
      }

      const dy = offsetY + y * cellH;
      for (let x = 0; x < grid.cols; x++) {
        const idx = y * grid.cols + x;
        const inten = grid.intensity[idx];
        const override = grid.charOverride[idx];

        let glyphIdx = 0;
        if (override >= 0 && rampLen + override < this.totalGlyphs) {
          if (inten <= 0.02) continue;
          glyphIdx = rampLen + override;
        } else {
          if (inten <= 0.03) continue;
          glyphIdx = Math.min(rampMax, Math.max(1, Math.round(inten * rampMax)));
        }

        const cPos = grid.colorPos[idx];
        const colorRow = Math.min(
          colorMax,
          Math.max(0, Math.round((cPos * 0.78 + inten * 0.22) * colorMax)),
        );

        const sx = glyphIdx * cellW;
        const sy = colorRow * cellH;
        const dx = offsetX + x * cellW + rowShiftPx;
        bCtx.drawImage(
          this.atlasCanvas,
          sx,
          sy,
          cellW,
          cellH,
          dx,
          dy,
          cellW,
          cellH,
        );
      }
    }

    // Composite to target canvas with subtle kick pulse
    targetCtx.save();
    targetCtx.fillStyle = theme.bgHex;
    targetCtx.fillRect(0, 0, width, height);

    const pulseScale = 1 + frame.kickStrength * 0.016;
    if (pulseScale > 1.001) {
      targetCtx.translate(width * 0.5, height * 0.5);
      targetCtx.scale(pulseScale, pulseScale);
      targetCtx.translate(-width * 0.5, -height * 0.5);
    }

    targetCtx.drawImage(this.baseCanvas, 0, 0);

    // Beat chromatic split (shifted lighter echo on heavy kicks/snares)
    if (options.glitch && (frame.kickStrength > 0.55 || frame.snareStrength > 0.55)) {
      const splitPx = Math.round(
        (frame.kickStrength * 3 + frame.snareStrength * 4),
      );
      if (splitPx > 0) {
        targetCtx.save();
        targetCtx.globalAlpha = 0.22;
        targetCtx.globalCompositeOperation = 'lighter';
        targetCtx.drawImage(this.baseCanvas, splitPx, 0);
        targetCtx.drawImage(this.baseCanvas, -splitPx, 0);
        targetCtx.restore();
      }
    }

    // Phosphor Bloom Glow via downscaled offscreen canvas
    if (options.glow > 0.04) {
      const gw = Math.max(64, Math.floor(width / 4));
      const gh = Math.max(36, Math.floor(height / 4));
      if (this.glowCanvas.width !== gw || this.glowCanvas.height !== gh) {
        this.glowCanvas.width = gw;
        this.glowCanvas.height = gh;
      }
      this.glowCtx.clearRect(0, 0, gw, gh);
      this.glowCtx.drawImage(this.baseCanvas, 0, 0, gw, gh);

      targetCtx.save();
      targetCtx.globalCompositeOperation = 'lighter';
      targetCtx.globalAlpha =
        Math.min(0.85, options.glow * (0.42 + frame.energySmooth * 0.35 + frame.kickStrength * 0.22));
      targetCtx.imageSmoothingEnabled = true;
      targetCtx.drawImage(this.glowCanvas, 0, 0, width, height);
      targetCtx.restore();
    }

    targetCtx.restore();

    // CRT Scanlines + subtle vignette
    if (options.scanlines) {
      targetCtx.save();
      targetCtx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      const step = height >= 720 ? 4 : 3;
      for (let sy = 0; sy < height; sy += step) {
        targetCtx.fillRect(0, sy, width, 1);
      }
      const grad = targetCtx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        Math.min(width, height) * 0.32,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.74,
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.45)');
      targetCtx.fillStyle = grad;
      targetCtx.fillRect(0, 0, width, height);
      targetCtx.restore();
    }

    // Studio HUD Watermark
    if (options.showHud && options.trackName) {
      targetCtx.save();
      const pad = Math.max(14, Math.round(width * 0.02));
      const fontSize = Math.max(11, Math.round(height * 0.022));
      targetCtx.font = `600 ${fontSize}px "JetBrains Mono", Consolas, monospace`;
      targetCtx.textBaseline = 'bottom';

      const [ar, ag, ab] = theme.accentRgb;
      const label = `${options.trackName.toUpperCase()}  ·  ${options.bpm ?? 120} BPM${options.sceneName ? `  ·  ${options.sceneName.toUpperCase()}` : ''}`;
      const metrics = targetCtx.measureText(label);
      const pillW = metrics.width + 20;
      const pillH = fontSize + 12;

      targetCtx.fillStyle = 'rgba(5, 8, 16, 0.62)';
      targetCtx.fillRect(pad, height - pad - pillH, pillW, pillH);
      targetCtx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, 0.45)`;
      targetCtx.lineWidth = 1;
      targetCtx.strokeRect(pad, height - pad - pillH, pillW, pillH);

      targetCtx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, 0.92)`;
      targetCtx.fillText(label, pad + 10, height - pad - 6);
      targetCtx.restore();
    }
  }
}
