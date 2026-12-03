import { blendWindow, rings, sides, smoothProgress, sweep, vertexStride } from './sculpture-mesh.js';
import { cameraDistance, surfaceFlow } from './sculpture-renderer.js';
import { ParticleMask } from './particle-mask.js';

// Scan-convert one projected triangle into an alpha mask, independent of winding.
function fillTriangle(mask, points, a, b, c) {
  if (points[a + 1] > points[b + 1]) [a, b] = [b, a];
  if (points[b + 1] > points[c + 1]) [b, c] = [c, b];
  if (points[a + 1] > points[b + 1]) [a, b] = [b, a];
  const top = points[a + 1], middle = points[b + 1], bottom = points[c + 1];
  const start = Math.max(0, Math.ceil(top - .5));
  const end = Math.min(mask.height, Math.ceil(bottom - .5));
  const longSlope = (points[c] - points[a]) / (bottom - top);
  for (let row = start; row < end; row++) {
    const y = row + .5;
    const u = y < middle ? a : b, v = y < middle ? b : c;
    const x1 = points[a] + (y - top) * longSlope;
    const x2 = points[u] + (y - points[u + 1]) * (points[v] - points[u]) / (points[v + 1] - points[u + 1]);
    const left = Math.max(0, Math.ceil(Math.min(x1, x2) - .5));
    const right = Math.min(mask.width, Math.ceil(Math.max(x1, x2) - .5));
    if (right > left) mask.solid.fill(1, row * mask.width + left, row * mask.width + right);
  }
}

export function createSculptureSilhouette() {
  const rows = 64, columns = 8;
  const points = new Float32Array(rows * columns * 2);
  const mask = new ParticleMask(96);
  const lastRotation = new Float32Array(4);
  let lastUpdate = -Infinity;
  let lastTarget;
  function update(from, to, progress, phase, scale, rotation) {
    const now = performance.now();
    const [qx, qy, qz, qw] = rotation;
    const alignment = Math.abs(qx * lastRotation[0] + qy * lastRotation[1] + qz * lastRotation[2] + qw * lastRotation[3]);
    if (to === lastTarget && now - lastUpdate < 40 && alignment > .9998) return;
    lastUpdate = now;
    lastTarget = to;
    lastRotation.set(rotation);
    // Use the same surface, delayed blend, deformation and camera as the vertex shader.
    for (let row = 0, out = 0; row < rows; row++) {
      const ring = row * rings / rows;
      const t = Math.max(0, Math.min(1, (progress - sweep[ring][0]) / blendWindow));
      const mix = smoothProgress(t);
      for (let col = 0; col < columns; col++) {
        const i = (ring * sides + col * sides / columns) * vertexStride;
        const x = from[i] + (to[i] - from[i]) * mix;
        const y = from[i + 1] + (to[i + 1] - from[i + 1]) * mix;
        let z = from[i + 2] + (to[i + 2] - from[i + 2]) * mix;
        const layer = surfaceFlow.layerFrequency * z;
        const twist = surfaceFlow.twist * (Math.sin(layer - phase) - Math.sin(layer));
        const cs = Math.cos(twist), sn = Math.sin(twist);
        const px = cs * x - sn * y, py = sn * x + cs * y;
        const across = surfaceFlow.waveX * px + surfaceFlow.waveY * py;
        z += surfaceFlow.wave * (Math.sin(across + phase) - Math.sin(across));
        const tx = 2 * (qy * z - qz * py), ty = 2 * (qz * px - qx * z), tz = 2 * (qx * py - qy * px);
        const vx = px + qw * tx + qy * tz - qz * ty;
        const vy = py + qw * ty + qz * tx - qx * tz;
        const vz = z + qw * tz + qx * ty - qy * tx;
        const fit = scale * cameraDistance / (cameraDistance - vz);
        points[out++] = (1 + vx * fit) * mask.width / 2;
        points[out++] = (1 - vy * fit) * mask.height / 2;
      }
    }
    mask.solid.fill(0);
    for (let row = 0; row < rows; row++) {
      const next = (row + 1) % rows;
      for (let col = 0; col < columns; col++) {
        const side = (col + 1) % columns;
        const a = 2 * (row * columns + col), b = 2 * (next * columns + col);
        const c = 2 * (row * columns + side), d = 2 * (next * columns + side);
        fillTriangle(mask, points, a, c, b);
        fillTriangle(mask, points, c, d, b);
      }
    }
    mask.rebuild();
  }
  return {mask, update};
}
