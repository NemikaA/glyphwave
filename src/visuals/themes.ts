export type ThemeId =
  | 'true-color'
  | 'editorial-noir'
  | 'risograph-paper'
  | 'liquid-chrome'
  | 'midnight-velvet'
  | 'crimson-mirage'
  | 'amber-cinema'
  | 'acid-phosphor'
  | 'cyber-neon';

export type CharsetId =
  | 'filigree'
  | 'editorial'
  | 'halftone'
  | 'architectural'
  | 'classic'
  | 'braille';

export interface ColorStop {
  pos: number; // 0..1
  rgb: [number, number, number];
}

export interface VisualTheme {
  id: ThemeId;
  name: string;
  isLightMode: boolean;
  bgHex: string;
  bgRgb: [number, number, number];
  swatchColors: [string, string, string];
  paletteStops: ColorStop[];
  edgeAccentRgb: [number, number, number];
  accentRgb: [number, number, number];
  defaultScanlines: boolean;
  defaultGlow: number;
  defaultContrast: number;
}

export interface CharsetDef {
  id: CharsetId;
  name: string;
  ramp: string; // Ordered empty/sparse -> dense/bright, 8..32 chars
}

export const CHARSETS: Record<CharsetId, CharsetDef> = {
  filigree: {
    id: 'filigree',
    name: 'Filigree Micro',
    ramp: ' .·,:;+*?%S#@',
  },
  editorial: {
    id: 'editorial',
    name: 'Editorial Shape',
    ramp: ' .,:;i1tfLCG08@',
  },
  halftone: {
    id: 'halftone',
    name: 'Halftone Dots',
    ramp: ' .·•◦○◎●▓█',
  },
  architectural: {
    id: 'architectural',
    name: 'Architectural',
    ramp: ' .:-=+*#%░▒▓█',
  },
  classic: {
    id: 'classic',
    name: 'Classic ASCII',
    ramp: ' .:-=+*#%@',
  },
  braille: {
    id: 'braille',
    name: 'Braille Matrix',
    ramp: ' ⠁⠂⠃⠇⠏⠟⠿⡿⣿',
  },
};

export const THEMES: Record<ThemeId, VisualTheme> = {
  'true-color': {
    id: 'true-color',
    name: 'True-Color Filigree',
    isLightMode: false,
    bgHex: '#000000',
    bgRgb: [0, 0, 0],
    swatchColors: ['#000000', '#ff3b7f', '#52e5ff'],
    paletteStops: [
      { pos: 0.0, rgb: [24, 18, 36] },
      { pos: 0.35, rgb: [235, 68, 124] },
      { pos: 0.7, rgb: [255, 196, 92] },
      { pos: 1.0, rgb: [120, 238, 255] },
    ],
    edgeAccentRgb: [255, 244, 232],
    accentRgb: [255, 128, 178],
    defaultScanlines: false,
    defaultGlow: 0.42,
    defaultContrast: 1.45,
  },
  'editorial-noir': {
    id: 'editorial-noir',
    name: 'Editorial Noir',
    isLightMode: false,
    bgHex: '#040406',
    bgRgb: [4, 4, 6],
    swatchColors: ['#09090d', '#9ca3af', '#f4f4f0'],
    paletteStops: [
      { pos: 0.0, rgb: [32, 34, 42] },
      { pos: 0.4, rgb: [130, 138, 152] },
      { pos: 0.78, rgb: [222, 226, 232] },
      { pos: 1.0, rgb: [248, 248, 244] },
    ],
    edgeAccentRgb: [235, 244, 255],
    accentRgb: [244, 244, 240],
    defaultScanlines: false,
    defaultGlow: 0.32,
    defaultContrast: 2.15,
  },
  'risograph-paper': {
    id: 'risograph-paper',
    name: 'Risograph Print',
    isLightMode: true,
    bgHex: '#f3efe6',
    bgRgb: [243, 239, 230],
    swatchColors: ['#f3efe6', '#2b2b32', '#d62828'],
    paletteStops: [
      { pos: 0.0, rgb: [148, 144, 136] },
      { pos: 0.45, rgb: [68, 68, 76] },
      { pos: 0.8, rgb: [28, 28, 34] },
      { pos: 1.0, rgb: [14, 14, 18] },
    ],
    edgeAccentRgb: [214, 40, 40],
    accentRgb: [214, 40, 40],
    defaultScanlines: false,
    defaultGlow: 0.08,
    defaultContrast: 2.0,
  },
  'liquid-chrome': {
    id: 'liquid-chrome',
    name: 'Liquid Chrome',
    isLightMode: false,
    bgHex: '#04060a',
    bgRgb: [4, 6, 10],
    swatchColors: ['#0b1320', '#5b8cff', '#eef6ff'],
    paletteStops: [
      { pos: 0.0, rgb: [24, 38, 66] },
      { pos: 0.42, rgb: [86, 140, 245] },
      { pos: 0.78, rgb: [195, 224, 255] },
      { pos: 1.0, rgb: [250, 253, 255] },
    ],
    edgeAccentRgb: [165, 220, 255],
    accentRgb: [120, 185, 255],
    defaultScanlines: false,
    defaultGlow: 0.45,
    defaultContrast: 2.1,
  },
  'midnight-velvet': {
    id: 'midnight-velvet',
    name: 'Midnight Velvet',
    isLightMode: false,
    bgHex: '#070512',
    bgRgb: [7, 5, 18],
    swatchColors: ['#1b1038', '#d977a9', '#ffe5d9'],
    paletteStops: [
      { pos: 0.0, rgb: [62, 34, 118] },
      { pos: 0.42, rgb: [198, 92, 162] },
      { pos: 0.78, rgb: [255, 174, 152] },
      { pos: 1.0, rgb: [255, 242, 232] },
    ],
    edgeAccentRgb: [255, 198, 176],
    accentRgb: [244, 143, 177],
    defaultScanlines: false,
    defaultGlow: 0.48,
    defaultContrast: 1.95,
  },
  'crimson-mirage': {
    id: 'crimson-mirage',
    name: 'Crimson Mirage',
    isLightMode: false,
    bgHex: '#050203',
    bgRgb: [5, 2, 3],
    swatchColors: ['#2a060b', '#e63946', '#fff1e6'],
    paletteStops: [
      { pos: 0.0, rgb: [86, 12, 22] },
      { pos: 0.42, rgb: [224, 48, 62] },
      { pos: 0.78, rgb: [255, 138, 92] },
      { pos: 1.0, rgb: [255, 244, 236] },
    ],
    edgeAccentRgb: [255, 92, 92],
    accentRgb: [242, 68, 78],
    defaultScanlines: false,
    defaultGlow: 0.44,
    defaultContrast: 2.1,
  },
  'amber-cinema': {
    id: 'amber-cinema',
    name: 'Amber Cinema',
    isLightMode: false,
    bgHex: '#090502',
    bgRgb: [9, 5, 2],
    swatchColors: ['#2c1403', '#f59e0b', '#fef3c7'],
    paletteStops: [
      { pos: 0.0, rgb: [78, 30, 6] },
      { pos: 0.44, rgb: [228, 126, 18] },
      { pos: 0.8, rgb: [255, 200, 82] },
      { pos: 1.0, rgb: [255, 246, 212] },
    ],
    edgeAccentRgb: [255, 212, 118],
    accentRgb: [245, 158, 11],
    defaultScanlines: true,
    defaultGlow: 0.42,
    defaultContrast: 2.05,
  },
  'acid-phosphor': {
    id: 'acid-phosphor',
    name: 'Acid Phosphor',
    isLightMode: false,
    bgHex: '#020804',
    bgRgb: [2, 8, 4],
    swatchColors: ['#062410', '#10b981', '#bbf7d0'],
    paletteStops: [
      { pos: 0.0, rgb: [8, 56, 26] },
      { pos: 0.45, rgb: [26, 208, 96] },
      { pos: 0.82, rgb: [130, 255, 168] },
      { pos: 1.0, rgb: [232, 255, 240] },
    ],
    edgeAccentRgb: [160, 255, 192],
    accentRgb: [52, 211, 153],
    defaultScanlines: true,
    defaultGlow: 0.5,
    defaultContrast: 2.1,
  },
  'cyber-neon': {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    isLightMode: false,
    bgHex: '#040610',
    bgRgb: [4, 6, 16],
    swatchColors: ['#0b132b', '#00f5d4', '#ff2a85'],
    paletteStops: [
      { pos: 0.0, rgb: [22, 34, 82] },
      { pos: 0.36, rgb: [0, 214, 255] },
      { pos: 0.7, rgb: [188, 62, 255] },
      { pos: 1.0, rgb: [255, 86, 176] },
    ],
    edgeAccentRgb: [0, 245, 212],
    accentRgb: [0, 245, 212],
    defaultScanlines: true,
    defaultGlow: 0.52,
    defaultContrast: 2.0,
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
