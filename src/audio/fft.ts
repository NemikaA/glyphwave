/**
 * Pure TypeScript Radix-2 Cooley-Tukey FFT for real-valued windowed audio signals.
 * Precomputes Hann window, bit-reversal permutation, and twiddle factors for N = 2048.
 */

export const FFT_SIZE = 2048;
export const FFT_HALF = FFT_SIZE >> 1;

const LOG2_N = 11; // 2^11 = 2048

const hannWindow = new Float32Array(FFT_SIZE);
const bitRev = new Uint16Array(FFT_SIZE);
const cosTable = new Float32Array(FFT_HALF);
const sinTable = new Float32Array(FFT_HALF);

// Reusable scratch buffers for single-threaded DSP analysis
const realBuf = new Float32Array(FFT_SIZE);
const imagBuf = new Float32Array(FFT_SIZE);

(function initTables() {
  for (let i = 0; i < FFT_SIZE; i++) {
    hannWindow[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
    let x = i;
    let r = 0;
    for (let b = 0; b < LOG2_N; b++) {
      r = (r << 1) | (x & 1);
      x >>= 1;
    }
    bitRev[i] = r;
  }
  for (let i = 0; i < FFT_HALF; i++) {
    const angle = (-2 * Math.PI * i) / FFT_SIZE;
    cosTable[i] = Math.cos(angle);
    sinTable[i] = Math.sin(angle);
  }
})();

/**
 * Computes normalized half-spectrum magnitudes (length FFT_HALF = 1024)
 * from a real input frame of length >= FFT_SIZE (or zero-padded if shorter).
 */
export function fftReal(
  input: Float32Array,
  magOut: Float32Array,
  applyWindow = true,
): void {
  const len = Math.min(input.length, FFT_SIZE);

  // Bit-reversed load + Hann windowing
  for (let i = 0; i < FFT_SIZE; i++) {
    const rev = bitRev[i];
    const sample = rev < len ? input[rev] : 0;
    realBuf[i] = applyWindow ? sample * hannWindow[rev] : sample;
    imagBuf[i] = 0;
  }

  // Iterative Cooley-Tukey butterflies
  for (let size = 2; size <= FFT_SIZE; size <<= 1) {
    const half = size >> 1;
    const step = FFT_SIZE / size;
    for (let start = 0; start < FFT_SIZE; start += size) {
      let tableIdx = 0;
      for (let k = 0; k < half; k++) {
        const cos = cosTable[tableIdx];
        const sin = sinTable[tableIdx];
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;

        const or = realBuf[oddIdx];
        const oi = imagBuf[oddIdx];
        const tr = or * cos - oi * sin;
        const ti = or * sin + oi * cos;

        realBuf[oddIdx] = realBuf[evenIdx] - tr;
        imagBuf[oddIdx] = imagBuf[evenIdx] - ti;
        realBuf[evenIdx] += tr;
        imagBuf[evenIdx] += ti;

        tableIdx += step;
      }
    }
  }

  // Output positive frequency magnitudes normalized by FFT_SIZE / 2
  const norm = 2 / FFT_SIZE;
  const outLen = Math.min(magOut.length, FFT_HALF);
  for (let i = 0; i < outLen; i++) {
    const re = realBuf[i];
    const im = imagBuf[i];
    magOut[i] = Math.sqrt(re * re + im * im) * norm;
  }
}
