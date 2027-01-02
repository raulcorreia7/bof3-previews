/**
 * Compact 16-byte little-endian binary frame protocol (`B3FR`) emitted by the
 * Rust Axum `/api/v1/studio/engine/ws` binary WebSocket endpoint.
 *
 * Layout:
 * - [0..4]   ASCII magic "B3FR"
 * - [4..6]   width: u16 LE
 * - [6..8]   height: u16 LE
 * - [8..12]  frameIndex: u32 LE
 * - [12]     format: u8 (0 = RGBA8 raw pixels, 1 = PNG)
 * - [13]     mode: u8 (0 = stopped, 1 = playing, 2 = paused)
 * - [14..16] reserved: u16 LE
 * - [16..]   payload bytes
 */

export const B3FR_HEADER_BYTES = 16;
export const B3FR_FORMAT_RGBA8 = 0;
export const B3FR_FORMAT_PNG = 1;

export type B3frFrameFormat = "rgba8" | "png";
export type B3frPlayMode = "stopped" | "playing" | "paused";

export interface B3frFramePacket {
  width: number;
  height: number;
  frameIndex: number;
  format: B3frFrameFormat;
  mode: B3frPlayMode;
  payload: Uint8ClampedArray<ArrayBuffer>;
}

export function decodeB3frPacket(buffer: ArrayBuffer): B3frFramePacket | null {
  if (buffer.byteLength < B3FR_HEADER_BYTES) return null;
  const view = new DataView(buffer);
  const m0 = view.getUint8(0);
  const m1 = view.getUint8(1);
  const m2 = view.getUint8(2);
  const m3 = view.getUint8(3);
  if (m0 !== 0x42 || m1 !== 0x33 || m2 !== 0x46 || m3 !== 0x52) return null;

  const width = view.getUint16(4, true);
  const height = view.getUint16(6, true);
  const frameIndex = view.getUint32(8, true);
  const rawFormat = view.getUint8(12);
  const rawMode = view.getUint8(13);

  if (width === 0 || height === 0) return null;
  if (rawFormat !== B3FR_FORMAT_RGBA8 && rawFormat !== B3FR_FORMAT_PNG) return null;

  const format: B3frFrameFormat = rawFormat === B3FR_FORMAT_RGBA8 ? "rgba8" : "png";
  const mode: B3frPlayMode =
    rawMode === 1 ? "playing" : rawMode === 2 ? "paused" : "stopped";

  const payload = new Uint8ClampedArray(buffer, B3FR_HEADER_BYTES);
  if (format === "rgba8" && payload.byteLength !== width * height * 4) {
    return null;
  }

  return { width, height, frameIndex, format, mode, payload };
}
