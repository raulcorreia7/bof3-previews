export const dwellMs = 1200;
export const dissolveMs = 1000;
const segmentMs = dwellMs + dissolveMs;

export function cyclePosition(ms: number, last: number): number {
  const phase = ms % (last * segmentMs + dwellMs);
  const stage = Math.floor(phase / segmentMs);
  const t = Math.max(0, (phase % segmentMs - dwellMs) / dissolveMs);
  return stage + t ** 3 * (10 + t * (6 * t - 15));
}

// Invert the monotone envelope only when starting from a manually scrubbed frame.
export function cycleTime(position: number): number {
  const stage = Math.floor(position);
  if (stage === position) return stage * segmentMs;
  let low = stage * segmentMs + dwellMs;
  let high = low + dissolveMs;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (cyclePosition(mid, stage + 1) < position) low = mid;
    else high = mid;
  }
  return high;
}

// IEC 61966-2-1 and Ottosson's D65 matrices, in row order for vec3 * mat3.
export const srgb = { encoded: 0.04045, linear: 0.0031308, slope: 12.92, offset: 0.055, gamma: 2.4 };
export const rgbToLms = [
  0.4122214708, 0.5363325363, 0.0514459929,
  0.2119034982, 0.6806995451, 0.1073969566,
  0.0883024619, 0.2817188376, 0.6299787005,
];
export const lmsToLab = [
  0.2104542553, 0.793617785, -0.0040720468,
  1.9779984951, -2.428592205, 0.4505937099,
  0.0259040371, 0.7827717662, -0.808675766,
];
export const labToLms = [
  1, 0.3963377774, 0.2158037573,
  1, -0.1055613458, -0.0638541728,
  1, -0.0894841775, -1.291485548,
];
export const lmsToRgb = [
  4.0767416621, -3.3077115913, 0.2309699292,
  -1.2684380046, 2.6097574011, -0.3413193965,
  -0.0041960863, -0.7034186147, 1.707614701,
];
