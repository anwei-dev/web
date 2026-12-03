// Sweep an elliptical cross-section along each plate's closed centreline.
// The palette and six paths match the gallery's pre-rendered plates.
const profiles = {
  knot:  { turns: 2, lobes: 3, depth: .47, waves: 3, height: .67, width: .32, thickness: .22, twist: 1, roll: -.49 },
  tide:  { turns: 1, lobes: 5, depth: .23, waves: 3, height: .64, width: .33, thickness: .21, twist: 1, roll: -.33 },
  shell: { turns: 1, lobes: 2, depth: .32, waves: 2, height: .57, width: .60, thickness: .12, twist: 2, roll: -.17 },
  twin:  { turns: 2, lobes: 5, depth: .24, waves: 5, height: .57, width: .20, thickness: .17, twist: 1, roll: -.01 },
  fold:  { turns: 1, lobes: 4, depth: .14, waves: 4, height: .55, width: .49, thickness: .12, twist: 2, roll: .15 },
  orbit: { turns: 3, lobes: 2, depth: .37, waves: 2, height: .64, width: .20, thickness: .17, twist: 1, roll: .31 }
};
// Relative heft for the eight gallery finishes, in plate-number order.
const finishes = [
  { color: 0xec773d, inertia: 10.50 }, // 铜烬
  { color: 0xb3c8b7, inertia: 1.10 },  // 雾杉
  { color: 0xa2a3df, inertia: 5.80 },  // 暮蓝
  { color: 0xd5ae60, inertia: 15.00 }, // 砂金
  { color: 0xe0b6a6, inertia: 2.35 },  // 贝粉
  { color: 0x88b6c8, inertia: 1.55 },  // 冰湾
  { color: 0xd2cf81, inertia: .78 },   // 麦芒
  { color: 0xbc898f, inertia: 3.70 }   // 酒渍
];
export const rings = 384;
export const sides = 64;
const tau = Math.PI * 2;
export const vertexStride = 9;
const circleX = Float64Array.from({length: sides}, (_, i) => Math.cos(tau * i / sides));
const circleY = Float64Array.from({length: sides}, (_, i) => Math.sin(tau * i / sides));

// Neighbouring sections of the closed ribbon enter the morph at different times.
// Store the derivative too, so specular highlights follow the intermediate surface.
export const blendWindow = .78;
export const sweep = Array.from({length: rings}, (_, i) => {
  const u = tau * i / rings;
  const amplitude = (1 - blendWindow) / 2;
  return [amplitude * (1 - Math.cos(u)), amplitude * Math.sin(u)];
});

export function makeDelays() {
  const delays = new Float32Array(rings * sides * 2);
  for (let ring = 0; ring < rings; ring++) {
    const [delay, slope] = sweep[ring];
    for (let side = 0; side < sides; side++) {
      const i = (ring * sides + side) * 2;
      delays[i] = delay;
      delays[i + 1] = slope;
    }
  }
  return delays;
}

// Each detail level samples the same surface, including its original smooth normals.
export function makeIndices(ringStep, sideStep) {
  const indices = new Uint16Array((rings / ringStep) * (sides / sideStep) * 6);
  let offset = 0;
  for (let ring = 0; ring < rings; ring += ringStep) {
    const nextRing = (ring + ringStep) % rings;
    for (let side = 0; side < sides; side += sideStep) {
      const nextSide = (side + sideStep) % sides;
      const a = ring * sides + side;
      const b = nextRing * sides + side;
      const c = ring * sides + nextSide;
      const d = nextRing * sides + nextSide;
      indices[offset++] = a;
      indices[offset++] = c;
      indices[offset++] = b;
      indices[offset++] = c;
      indices[offset++] = d;
      indices[offset++] = b;
    }
  }
  return indices;
}

function fillTangents(vertices) {
  const alongScale = rings / (2 * tau);
  const aroundScale = sides / (2 * tau);
  for (let ring = 0; ring < rings; ring++) {
    for (let side = 0; side < sides; side++) {
      const ahead = (((ring + 1) % rings) * sides + side) * vertexStride;
      const behind = (((ring + rings - 1) % rings) * sides + side) * vertexStride;
      const right = (ring * sides + (side + 1) % sides) * vertexStride;
      const left = (ring * sides + (side + sides - 1) % sides) * vertexStride;
      const offset = (ring * sides + side) * vertexStride;
      for (let axis = 0; axis < 3; axis++) {
        vertices[offset + 3 + axis] = (vertices[ahead + axis] - vertices[behind + axis]) * alongScale;
        vertices[offset + 6 + axis] = (vertices[right + axis] - vertices[left + axis]) * aroundScale;
      }
    }
  }
}

export function smoothProgress(t) {
  return t * t * (3 - 2 * t);
}

// Preserve the visible geometry if a running morph is retargeted.
// Capture the on-screen shape and its tangents before retargeting the GPU.
export function sampleMorph(from, to, progress) {
  if (progress <= 0) return from;
  if (progress >= 1) return to;
  const vertices = new Float32Array(from.vertices.length);
  for (let ring = 0; ring < rings; ring++) {
    const [delay, derivative] = sweep[ring];
    const t = Math.max(0, Math.min(1, (progress - delay) / blendWindow));
    const weight = smoothProgress(t);
    const slope = -6 * t * (1 - t) * derivative / blendWindow;
    for (let side = 0; side < sides; side++) {
      const offset = (ring * sides + side) * vertexStride;
      for (let k = 0; k < vertexStride; k++) {
        const i = offset + k;
        vertices[i] = from.vertices[i] + weight * (to.vertices[i] - from.vertices[i]);
      }
      for (let axis = 0; axis < 3; axis++) {
        const i = offset + axis;
        vertices[i + 3] += slope * (to.vertices[i] - from.vertices[i]);
      }
    }
  }
  const weight = smoothProgress(progress);
  return {
    vertices,
    inertia: from.inertia + weight * (to.inertia - from.inertia),
    scale: from.scale + weight * (to.scale - from.scale),
    color: from.color.map((value, i) => value + weight * (to.color[i] - value))
  };
}

export function makeMesh(plate) {
  const [family, finish] = plate.split('-');
  const p = profiles[family];
  const variant = Number(finish) - 1;
  if (!p || !Number.isInteger(variant) || variant < 0 || variant >= finishes.length) {
    throw new Error('Unknown sculpture: ' + plate);
  }
  const vertices = new Float32Array(rings * sides * vertexStride);
  const tilt = .53 + variant * .055;
  const roll = p.roll + variant * .12;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // Estimate the mean moment of inertia about the three axes of a uniform-density tube.
  const area = Math.PI * p.width * p.thickness;
  const sectionRadiusSquared = (p.width ** 2 + p.thickness ** 2) / 4;
  let shapeInertia = 0;
  let maxRadiusSquared = 0;
  for (let ring = 0; ring < rings; ring++) {
    const u = tau * ring / rings + variant * .11;
    const x = Math.cos(p.turns * u);
    const y = Math.sin(p.turns * u);
    const r = 1 + p.depth * Math.cos(p.lobes * u);
    const z = p.height * Math.sin(p.waves * u);
    const dr = -p.depth * p.lobes * Math.sin(p.lobes * u);
    const dx = dr * x - r * p.turns * y;
    const dy = dr * y + r * p.turns * x;
    const dz = p.height * p.waves * Math.cos(p.waves * u);
    // Horizontal normal, then binormal, define a periodic frame around the path.
    const horizontal = Math.hypot(dx, dy);
    const tangentLength = Math.hypot(horizontal, dz);
    const segmentMass = area * tangentLength * tau / rings;
    shapeInertia += (2 / 3) * segmentMass * (r*r + z*z + sectionRadiusSquared);
    const nx = dy / horizontal;
    const ny = -dx / horizontal;
    const bx = -dz * ny / tangentLength;
    const by = dz * nx / tangentLength;
    const bz = -horizontal / tangentLength;
    const twist = p.twist * u + variant * .17;
    const cosTwist = Math.cos(twist);
    const sinTwist = Math.sin(twist);
    for (let side = 0; side < sides; side++) {
      const across = p.width * circleX[side];
      const through = p.thickness * circleY[side];
      const n = across * cosTwist - through * sinTwist;
      const b = across * sinTwist + through * cosTwist;
      const px = r * x + nx * n + bx * b;
      const py = r * y + ny * n + by * b;
      const pz = z + bz * b;
      const offset = (ring * sides + side) * vertexStride;
      const tiltedY = ct * py - st * pz;
      vertices[offset] = cr * px - sr * tiltedY;
      vertices[offset + 1] = sr * px + cr * tiltedY;
      vertices[offset + 2] = st * py + ct * pz;
      maxRadiusSquared = Math.max(maxRadiusSquared, px * px + py * py + pz * pz);
    }
  }
  fillTangents(vertices);
  const material = finishes[variant];
  const rgb = material.color;
  return {
    vertices,
    inertia: .9 * material.inertia + .1 * shapeInertia,
    scale: .94 / (Math.sqrt(maxRadiusSquared) + .12),
    color: [(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255]
  };
}
