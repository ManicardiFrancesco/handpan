/* Surface directions as texture bytes: each unit normal folds onto a square
 * (octahedral mapping) and keeps 16 bits per axis, split over RGBA. */

/**
 * Bake part of one shell's normal map.
 * @param {import('./surface.mjs').HandpanSurface} surface
 * @param {'top'|'bottom'} side
 * @param {number} size texels per side of the shell's square
 * @param {{left:number, top:number, right:number, bottom:number}} area texels, end exclusive
 * @returns {Uint8Array} RGBA rows
 */
export function encodeNormals(surface, side, size, { left, top, right, bottom }) {
  const bytes = new Uint8Array((right - left) * (bottom - top) * 4), direction = side === 'bottom' ? -1 : 1;
  let offset = 0;
  for (let row = top; row < bottom; row++) {
    const z = (row + 0.5) / size * 2 - 1;
    for (let col = left; col < right; col++) {
      const p = surface.sample((col + 0.5) / size * 2 - 1, z, side);
      const sum = Math.abs(p[3]) + Math.abs(p[4]) + Math.abs(p[5]);
      let nx = p[3] / sum * direction, ny = p[5] / sum * direction;
      if (p[4] * direction < 0) {
        const old = nx;
        nx = (1 - Math.abs(ny)) * (nx >= 0 ? 1 : -1);
        ny = (1 - Math.abs(old)) * (ny >= 0 ? 1 : -1);
      }
      const a = Math.round((nx * 0.5 + 0.5) * 65535), b = Math.round((ny * 0.5 + 0.5) * 65535);
      bytes[offset++] = a >> 8; bytes[offset++] = b >> 8;
      bytes[offset++] = a & 255; bytes[offset++] = b & 255;
    }
  }
  return bytes;
}
