/* The instrument as triangles: both shells, the rolled rim, and the gu port.
 *
 * Every vertex holds position, normal, its place on the flat shell, and which
 * part it belongs to: 0 top shell, -1 bottom shell, 1 rim, 2 port wall.
 */
const TAU = Math.PI * 2, STRIDE = 9;

/** Mesh budgets. `finest` is the longest triangle side left near a dome or dimple. */
export const MESHES = {
  small: { segments: 144, rings: 80, around: 12, passes: 1, finest: 0.005, limit: 52_000 }, // 16-bit indices
  phone: { segments: 192, rings: 112, around: 20, passes: 1, finest: 0.007, limit: Infinity },
  desktop: { segments: 256, rings: 144, around: 32, passes: 1, finest: 0.005, limit: Infinity },
  // Extra passes follow only the rims of domes and dimples, whose outline shows when seen edge-on.
  fine: { segments: 256, rings: 144, around: 48, passes: 1, finest: 0.005, limit: Infinity, edgePasses: 3, edgeFinest: 0.0014 },
};

export const vertexAt = (surface, x, z, side) => [...surface.sample(x, z, side), x, z, side === 'bottom' ? -1 : 0];

/** Whether a triangle this large touches the area around a field's dome or dimple. */
const nearCap = (f, x, z, largest) => Math.hypot(x - f.O[0], z - f.O[2]) < f.coreReach * 1.35 + largest;

/** Whether it touches the narrow edge of one. */
function nearCapEdge(f, x, z, largest) {
  if (!nearCap(f, x, z, largest)) return false;
  const q = [x - f.O[0], f.px * (x - f.O[0]) + f.pz * (z - f.O[2]), z - f.O[2]];
  const along = axis => q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2];
  const u = along(f.U), v = along(f.V);
  return f.caps.some(cap => Math.abs(Math.hypot(u / cap.Ru, v / cap.Rv) - 1) * Math.min(cap.Ru, cap.Rv) < largest * 0.7 + 0.0015);
}

function refine(surface, vertices, triangles, passes, finest, limit, touches) {
  const key = (a, b) => (a < b ? `${a}/${b}` : `${b}/${a}`);
  for (let pass = 0; pass < passes; pass++) {
    const mids = new Map();
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
      const x = (vertices[a * STRIDE + 6] + vertices[b * STRIDE + 6] + vertices[c * STRIDE + 6]) / 3;
      const z = (vertices[a * STRIDE + 7] + vertices[b * STRIDE + 7] + vertices[c * STRIDE + 7]) / 3;
      const side = vertices[a * STRIDE + 8] < -0.5 ? 'bottom' : 'top';
      const length = (u, v) => Math.hypot(vertices[u * STRIDE + 6] - vertices[v * STRIDE + 6],
        vertices[u * STRIDE + 7] - vertices[v * STRIDE + 7]);
      const largest = Math.max(length(a, b), length(b, c), length(c, a));
      if (largest < finest || !surface.fields.some(f => f.side === side && touches(f, x, z, largest))) continue;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const id = key(u, v);
        if (mids.has(id) || vertices.length / STRIDE >= limit) continue;
        const mx = (vertices[u * STRIDE + 6] + vertices[v * STRIDE + 6]) / 2;
        const mz = (vertices[u * STRIDE + 7] + vertices[v * STRIDE + 7]) / 2;
        mids.set(id, vertices.length / STRIDE); vertices.push(...vertexAt(surface, mx, mz, side));
      }
    }
    if (!mids.size) break;
    const next = [];
    for (let i = 0; i < triangles.length; i += 3) {
      const [a, b, c] = triangles.slice(i, i + 3);
      const ab = mids.get(key(a, b)), bc = mids.get(key(b, c)), ca = mids.get(key(c, a));
      // Neighbouring triangles share every new edge vertex. The green splits
      // below prevent cracks where the finely sampled caps meet the shell.
      if (ab !== undefined && bc !== undefined && ca !== undefined) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else if (ab !== undefined && bc !== undefined) next.push(b, bc, ab, ab, bc, c, ab, c, a);
      else if (ab !== undefined && ca !== undefined) next.push(a, ab, ca, ab, b, c, ab, c, ca);
      else if (bc !== undefined && ca !== undefined) next.push(c, ca, bc, ca, a, b, ca, b, bc);
      else if (ab !== undefined) next.push(a, ab, c, ab, b, c);
      else if (bc !== undefined) next.push(b, bc, a, bc, c, a);
      else if (ca !== undefined) next.push(c, ca, b, ca, a, b);
      else next.push(a, b, c);
    }
    triangles = next;
  }
  return triangles;
}

/**
 * Build the whole instrument.
 * @param {import('./surface.mjs').HandpanSurface} surface
 * @param {typeof MESHES.desktop} budget
 * @returns {{vertices: Float32Array, indices: Uint32Array}}
 */
export function shellMesh(surface, { segments, rings, around, passes, finest, limit, edgePasses = 0, edgeFinest = 0 }) {
  const vertices = [];
  let indices = [];
  const push = (a, b, c) => {
    const start = vertices.length / STRIDE;
    vertices.push(...a, ...b, ...c); indices.push(start, start + 1, start + 2);
  };
  // Indexed geometry shares vertices, providing finer silhouettes and normals
  // while using less memory than an unindexed mesh.
  for (const side of ['top', 'bottom']) {
    const start = side === 'bottom' ? surface.port : 0;
    const offset = vertices.length / STRIDE;
    for (let i = 0; i <= rings; i++) {
      const rad = start + (1 - start) * i / rings;
      for (let j = 0; j <= segments; j++) {
        const angle = j / segments * TAU;
        vertices.push(...vertexAt(surface, Math.cos(angle) * rad, Math.sin(angle) * rad, side));
        if (i > 0 && j < segments) {
          const a = offset + (i - 1) * (segments + 1) + j, b = a + segments + 1;
          if (side === 'top') {
            indices.push(a, b + 1, b);
            if (i > 1 || start > 0) indices.push(a, a + 1, b + 1);
          } else {
            indices.push(a, b, b + 1);
            if (i > 1 || start > 0) indices.push(a, b + 1, a + 1);
          }
        }
      }
    }
  }
  indices = refine(surface, vertices, indices, passes, finest, limit, nearCap);
  indices = refine(surface, vertices, indices, edgePasses, edgeFinest, limit, nearCapEdge);
  // Rolled outer edge connects the shells; a dark equatorial seam adds depth.
  const rimVertex = (a, b) => {
    const rad = 1.002 + Math.cos(b) * 0.012;
    const y = Math.sin(b) * 0.02;
    return [Math.cos(a) * rad, y, Math.sin(a) * rad,
      Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b), 0, 0, 1];
  };
  // Sharing the shell's segments keeps the seam between them an even line.
  for (let j = 0; j < segments; j++) for (let k = 0; k < around; k++) {
    const a = j / segments * TAU, b = k / around * TAU;
    const a1 = (j + 1) / segments * TAU, b1 = (k + 1) / around * TAU;
    push(rimVertex(a, b), rimVertex(a1, b1), rimVertex(a1, b));
    push(rimVertex(a, b), rimVertex(a, b1), rimVertex(a1, b1));
  }
  // Inner wall of the bottom-shell gu port.
  const port = surface.port, y = surface.base(port, 0, 'bottom')[0];
  const wall = (angle, rad, height) => [Math.cos(angle) * rad, height, Math.sin(angle) * rad,
    -Math.cos(angle), -0.1, -Math.sin(angle), 0, 0, 2];
  for (let j = 0; j < 100; j++) {
    const a = j / 100 * TAU, b = (j + 1) / 100 * TAU;
    push(wall(a, port, y), wall(b, port, y), wall(b, port - 0.015, y + 0.11));
    push(wall(a, port, y), wall(b, port - 0.015, y + 0.11), wall(a, port - 0.015, y + 0.11));
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}
