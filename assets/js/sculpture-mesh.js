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
const finishes = [0xec773d, 0xb3c8b7, 0xa2a3df, 0xd5ae60, 0xe0b6a6, 0x88b6c8, 0xd2cf81, 0xbc898f];
const rings = 192;
const sides = 36;
const tau = Math.PI * 2;
const stride = 6;

export function makeIndices() {
  const indices = new Uint16Array(rings * sides * 6);
  let offset = 0;
  for (let ring = 0; ring < rings; ring++) {
    const nextRing = (ring + 1) % rings;
    for (let side = 0; side < sides; side++) {
      const nextSide = (side + 1) % sides;
      const a = ring * sides + side;
      const b = nextRing * sides + side;
      const c = ring * sides + nextSide;
      const d = nextRing * sides + nextSide;
      indices.set([a, c, b, c, d, b], offset);
      offset += 6;
    }
  }
  return indices;
}

function fillNormals(vertices) {
  for (let ring = 0; ring < rings; ring++) {
    for (let side = 0; side < sides; side++) {
      const ahead = (((ring + 1) % rings) * sides + side) * stride;
      const behind = (((ring + rings - 1) % rings) * sides + side) * stride;
      const right = (ring * sides + (side + 1) % sides) * stride;
      const left = (ring * sides + (side + sides - 1) % sides) * stride;
      const ux = vertices[ahead] - vertices[behind];
      const uy = vertices[ahead + 1] - vertices[behind + 1];
      const uz = vertices[ahead + 2] - vertices[behind + 2];
      const vx = vertices[right] - vertices[left];
      const vy = vertices[right + 1] - vertices[left + 1];
      const vz = vertices[right + 2] - vertices[left + 2];
      const nx = vy * uz - vz * uy;
      const ny = vz * ux - vx * uz;
      const nz = vx * uy - vy * ux;
      const length = Math.hypot(nx, ny, nz);
      const offset = (ring * sides + side) * stride + 3;
      vertices[offset] = nx / length;
      vertices[offset + 1] = ny / length;
      vertices[offset + 2] = nz / length;
    }
  }
}

export function makeMesh(plate) {
  const [family, finish] = plate.split('-');
  const p = profiles[family];
  const variant = Number(finish) - 1;
  if (!p || !Number.isInteger(variant) || variant < 0 || variant >= finishes.length) {
    throw new Error('Unknown sculpture: ' + plate);
  }
  const vertices = new Float32Array(rings * sides * stride);
  let radius = 0;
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
    const nx = dy / horizontal;
    const ny = -dx / horizontal;
    const bx = -dz * ny / tangentLength;
    const by = dz * nx / tangentLength;
    const bz = -horizontal / tangentLength;
    const twist = p.twist * u + variant * .17;
    const cosTwist = Math.cos(twist);
    const sinTwist = Math.sin(twist);
    for (let side = 0; side < sides; side++) {
      const v = tau * side / sides;
      const across = p.width * Math.cos(v);
      const through = p.thickness * Math.sin(v);
      const n = across * cosTwist - through * sinTwist;
      const b = across * sinTwist + through * cosTwist;
      const px = r * x + nx * n + bx * b;
      const py = r * y + ny * n + by * b;
      const pz = z + bz * b;
      const offset = (ring * sides + side) * stride;
      vertices[offset] = px;
      vertices[offset + 1] = py;
      vertices[offset + 2] = pz;
      radius = Math.max(radius, Math.hypot(px, py, pz));
    }
  }
  fillNormals(vertices);
  const rgb = finishes[variant];
  const tilt = .53 + variant * .055;
  const roll = p.roll + variant * .12;
  return {
    vertices,
    radius,
    color: [(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255],
    rest: [Math.cos(tilt), Math.sin(tilt), Math.cos(roll), Math.sin(roll)]
  };
}
