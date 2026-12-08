export type ThemeId =
  | 'cyber-neon'
  | 'crt-green'
  | 'amber-retro'
  | 'monochrome'
  | 'vaporwave'
  | 'inferno';

export type CharsetId = 'classic' | 'detailed' | 'blocks' | 'cyber' | 'minimal';

export interface ColorStop {
  pos: number; // 0..1
  rgb: [number, number, number];
}

export interface VisualTheme {
  id: ThemeId;
  name: string;
  bgHex: string;
  swatchColors: [string, string, string];
  paletteStops: ColorStop[];
  accentRgb: [number, number, number];
  defaultScanlines: boolean;
  defaultGlow: number;
}

export interface CharsetDef {
  id: CharsetId;
  name: string;
  ramp: string; // Ordered dark -> bright, starting with space
}

export const EXTRA_GLYPHS = '/\\|-+*#01<>^v=~';

export const CHARSETS: Record<CharsetId, CharsetDef> = {
  classic: {
    id: 'classic',
    name: 'Classic ASCII',
    ramp: ' .:-=+*#%@',
  },
  detailed: {
    id: 'detailed',
    name: 'Detailed Ramp',
    ramp: ' .\'`^",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
  },
  blocks: {
    id: 'blocks',
    name: 'Block Matrix',
    ramp: ' ░▒▓█',
  },
  cyber: {
    id: 'cyber',
    name: 'Cyber Glyphs',
    ramp: ' .·:+x*#%¥§Ø▓█',
  },
  minimal: {
    id: 'minimal',
    name: 'Minimalist Dots',
    ramp: ' .·•◦○◎●',
  },
};

export const THEMES: Record<ThemeId, VisualTheme> = {
  'cyber-neon': {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    bgHex: '#050711',
    swatchColors: ['#0b132b', '#00f5d4', '#ff2a85'],
    paletteStops: [
      { pos: 0.0, rgb: [18, 28, 66] },
      { pos: 0.35, rgb: [0, 212, 255] },
      { pos: 0.68, rgb: [176, 56, 255] },
      { pos: 1.0, rgb: [255, 64, 156] },
    ],
    accentRgb: [0, 245, 212],
    defaultScanlines: true,
    defaultGlow: 0.6,
  },
  'crt-green': {
    id: 'crt-green',
    name: 'CRT Phosphor',
    bgHex: '#020b05',
    swatchColors: ['#041f0d', '#18c958', '#a8ffbe'],
    paletteStops: [
      { pos: 0.0, rgb: [6, 52, 22] },
      { pos: 0.45, rgb: [24, 198, 86] },
      { pos: 0.8, rgb: [110, 255, 148] },
      { pos: 1.0, rgb: [220, 255, 232] },
    ],
    accentRgb: [64, 255, 130],
    defaultScanlines: true,
    defaultGlow: 0.65,
  },
  'amber-retro': {
    id: 'amber-retro',
    name: 'Amber Terminal',
    bgHex: '#0d0702',
    swatchColors: ['#2b1302', '#ff8c1a', '#ffe399'],
    paletteStops: [
      { pos: 0.0, rgb: [72, 28, 4] },
      { pos: 0.45, rgb: [232, 118, 12] },
      { pos: 0.82, rgb: [255, 190, 64] },
      { pos: 1.0, rgb: [255, 242, 196] },
    ],
    accentRgb: [255, 176, 48],
    defaultScanlines: true,
    defaultGlow: 0.55,
  },
  monochrome: {
    id: 'monochrome',
    name: 'Studio Mono',
    bgHex: '#050507',
    swatchColors: ['#1c1c22', '#8e92a4', '#ffffff'],
    paletteStops: [
      { pos: 0.0, rgb: [48, 52, 64] },
      { pos: 0.5, rgb: [165, 172, 188] },
      { pos: 1.0, rgb: [255, 255, 255] },
    ],
    accentRgb: [235, 240, 255],
    defaultScanlines: false,
    defaultGlow: 0.3,
  },
  vaporwave: {
    id: 'vaporwave',
    name: 'Vaporwave',
    bgHex: '#0c0519',
    swatchColors: ['#21094e', '#ff6ac1', '#4deeea'],
    paletteStops: [
      { pos: 0.0, rgb: [68, 22, 138] },
      { pos: 0.38, rgb: [255, 92, 188] },
      { pos: 0.72, rgb: [128, 176, 255] },
      { pos: 1.0, rgb: [82, 247, 238] },
    ],
    accentRgb: [255, 106, 193],
    defaultScanlines: true,
    defaultGlow: 0.65,
  },
  inferno: {
    id: 'inferno',
    name: 'Solar Inferno',
    bgHex: '#090306',
    swatchColors: ['#3b0918', '#ff4d29', '#fff3a1'],
    paletteStops: [
      { pos: 0.0, rgb: [88, 12, 42] },
      { pos: 0.4, rgb: [224, 48, 36] },
      { pos: 0.75, rgb: [255, 168, 28] },
      { pos: 1.0, rgb: [255, 248, 194] },
    ],
    accentRgb: [255, 96, 40],
    defaultScanlines: false,
    defaultGlow: 0.6,
  },
};

export const THEME_LIST: VisualTheme[] = Object.values(THEMES);
export const CHARSET_LIST: CharsetDef[] = Object.values(CHARSETS);

export function sampleThemeLut(
  theme: VisualTheme,
  lutSize = 32,
): Array<[number, number, number]> {
  const stops = theme.paletteStops;
  const lut: Array<[number, number, number]> = new Array(lutSize);

  for (let i = 0; i < lutSize; i++) {
    const t = lutSize <= 1 ? 0 : i / (lutSize - 1);
    let left = stops[0];
    let right = stops[stops.length - 1];
    for (let s = 0; s < stops.length - 1; s++) {
      if (t >= stops[s].pos && t <= stops[s + 1].pos) {
        left = stops[s];
        right = stops[s + 1];
        break;
      }
    }
    const span = Math.max(1e-5, right.pos - left.pos);
    const alpha = Math.max(0, Math.min(1, (t - left.pos) / span));
    lut[i] = [
      Math.round(left.rgb[0] + (right.rgb[0] - left.rgb[0]) * alpha),
      Math.round(left.rgb[1] + (right.rgb[1] - left.rgb[1]) * alpha),
      Math.round(left.rgb[2] + (right.rgb[2] - left.rgb[2]) * alpha),
    ];
  }

  return lut;
}
