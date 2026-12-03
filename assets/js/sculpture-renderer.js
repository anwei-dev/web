import { blendWindow, makeDelays, makeIndices, makeMesh, sampleMorph, smoothProgress, vertexStride } from './sculpture-mesh.js';

export const morphSeconds = 3.4;
export const cameraDistance = 7.5;
export const surfaceFlow = {layerFrequency: 1.8, twist: .32, wave: .19, waveX: 1.45, waveY: .86};
export const detailLevels = [
  {ringStep: 4, sideStep: 2, density: .9, maxEdge: 600},
  {ringStep: 2, sideStep: 2, density: 1.35, maxEdge: 900},
  {ringStep: 2, sideStep: 1, density: 1.8, maxEdge: 1280},
  {ringStep: 1, sideStep: 1, density: 2.5, maxEdge: 1680}
];
const vertexSource = `
  precision highp float;
  attribute vec3 sourcePoint, sourceAlong, sourceAround;
  attribute vec3 targetPoint, targetAlong, targetAround;
  attribute vec2 sweep;
  uniform float phase, progress;
  uniform vec4 orbit;
  uniform vec2 fit;
  varying mediump vec3 vNormal, vPosition;
  varying mediump float vGrain;

  vec2 turn(vec2 p, vec2 cs) {
    return vec2(p.x * cs.x - p.y * cs.y, p.x * cs.y + p.y * cs.x);
  }
  vec3 orient(vec3 p) {
    return p + 2.0 * cross(orbit.xyz, cross(orbit.xyz, p) + orbit.w * p);
  }
  void main() {
    vec3 p = targetPoint, along = targetAlong, around = targetAround;
    if (progress < 1.0) {
      const float windowSize = ${blendWindow};
      float t = clamp((progress - sweep.x) / windowSize, 0.0, 1.0);
      float weight = t * t * (3.0 - 2.0 * t);
      float slope = -6.0 * t * (1.0 - t) * sweep.y / windowSize;
      p = mix(sourcePoint, targetPoint, weight);
      along = mix(sourceAlong, targetAlong, weight) + (targetPoint - sourcePoint) * slope;
      around = mix(sourceAround, targetAround, weight);
    }
    vec3 n = cross(around, along);
    if (dot(n, n) < .00000001) n = cross(targetAround, targetAlong);
    n = normalize(n);
    vGrain = p.z * 118.0 + 2.0 * sin(p.x * 4.0);

    // Transform the normal with the inverse transpose of the local deformation Jacobian.
    float layer = ${surfaceFlow.layerFrequency} * p.z;
    float twist = ${surfaceFlow.twist} * (sin(layer - phase) - sin(layer));
    float slope = ${surfaceFlow.twist} * ${surfaceFlow.layerFrequency} * (cos(layer - phase) - cos(layer));
    vec2 cs = vec2(cos(twist), sin(twist));
    p.xy = turn(p.xy, cs);
    n.xy = turn(n.xy, cs);
    n.z -= slope * dot(vec2(-p.y, p.x), n.xy);

    vec2 direction = vec2(${surfaceFlow.waveX}, ${surfaceFlow.waveY});
    float across = dot(p.xy, direction);
    p.z += ${surfaceFlow.wave} * (sin(across + phase) - sin(across));
    n.xy -= ${surfaceFlow.wave} * (cos(across + phase) - cos(across)) * direction * n.z;

    vNormal = normalize(orient(n));
    vec3 viewPosition = orient(p);
    vPosition = viewPosition;
    const float cameraDistance = ${cameraDistance};
    gl_Position = vec4(viewPosition.xy * fit * cameraDistance, -viewPosition.z, cameraDistance - viewPosition.z);
  }
`;

const fragmentSource = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
  #else
    precision mediump float;
  #endif
  uniform vec3 metal;
  uniform float daylight;
  varying mediump vec3 vNormal, vPosition;
  varying mediump float vGrain;

  float softbox(float d) { return exp(-d * d); }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 eye = normalize(vec3(0.0, 0.0, 7.5) - vPosition);
    vec3 r = reflect(-eye, n);
    float horizon = r.y + .24 * r.x;
    float fill = .18 + .10 * daylight + .62 * softbox((r.y - .35) / .35)
                 + .38 * softbox((r.x + .62) / .19);
    float brush = .986 + .014 * cos(vGrain);
    float grazing = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 4.0);
    vec3 finish = mix(metal, vec3(.98, .94, .86), .26 * grazing);
    vec3 reflected = finish * fill * brush;
    // Broad studio reflections carry the volume; narrow strips resolve the rolled edges.
    reflected += vec3(.92, .83, .71) * softbox((horizon + .32) / .093);
    reflected += vec3(.49, .56, .65) * softbox((r.x - .52 + .13 * r.y) / .075);
    reflected += vec3(.28, .23, .18) * softbox((horizon + .112) / .018);
    reflected += .13 * grazing * (1.0 + max(r.y, 0.0));
    // Roll off strong highlights without losing their internal gradients.
    vec3 shoulder = max(reflected - .78, 0.0);
    vec3 color = min(reflected, .78) + .22 * (1.0 - exp(-shoulder / .22));
    gl_FragColor = vec4(color, 1.0);
  }
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

export function createRenderer(gl, onSurface) {
  const program = gl.createProgram();
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = [
      gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)
    ].filter(Boolean).join('\n');
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    gl.deleteProgram(program);
    throw new Error(message);
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);

  function meshAttributes(prefix) {
    return ['Point', 'Along', 'Around'].map(suffix => {
      const location = gl.getAttribLocation(program, prefix + suffix);
      gl.enableVertexAttribArray(location);
      return location;
    });
  }
  function bindMesh(locations, buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [i, location] of locations.entries()) {
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, vertexStride * 4, i * 12);
    }
  }
  const sourceLocations = meshAttributes('source');
  const targetLocations = meshAttributes('target');
  let sourceBuffer = gl.createBuffer();
  let targetBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, makeDelays(), gl.STATIC_DRAW);
  const sweepLocation = gl.getAttribLocation(program, 'sweep');
  gl.enableVertexAttribArray(sweepLocation);
  gl.vertexAttribPointer(sweepLocation, 2, gl.FLOAT, false, 0, 0);
  const topologies = detailLevels.map(({ringStep, sideStep}) => {
    const buffer = gl.createBuffer();
    const indices = makeIndices(ringStep, sideStep);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    return {buffer, count: indices.length};
  });
  let count = 0, fitX = 1, fitY = 1;
  const uniform = {};
  for (const name of ['phase', 'orbit', 'fit', 'metal', 'progress', 'daylight']) {
    uniform[name] = gl.getUniformLocation(program, name);
  }
  let source, target, targetPlate;
  let progress = 1;

  return {
    get transitioning() { return progress < 1; },
    get inertia() {
      return source.inertia + (target.inertia - source.inertia) * smoothProgress(progress);
    },
    resize(detail) {
      const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight;
      const smaller = Math.min(width, height);
      fitX = smaller / width;
      fitY = smaller / height;
      gl.viewport(0, 0, width, height);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, topologies[detail].buffer);
      count = topologies[detail].count;
    },
    setPlate(plate, animate = false, prepared = null) {
      const next = plate === targetPlate ? target : prepared || makeMesh(plate);
      targetPlate = plate;
      const morph = animate && target;
      source = morph ? sampleMorph(source, target, progress) : next;
      if (morph) {
        // The last target is already resident. Only an interrupted blend needs a new source upload.
        [sourceBuffer, targetBuffer] = [targetBuffer, sourceBuffer];
        bindMesh(sourceLocations, sourceBuffer);
        if (source !== target) gl.bufferData(gl.ARRAY_BUFFER, source.vertices, gl.DYNAMIC_DRAW);
      } else {
        bindMesh(sourceLocations, targetBuffer);
      }
      bindMesh(targetLocations, targetBuffer);
      if (morph || next !== target) gl.bufferData(gl.ARRAY_BUFFER, next.vertices, gl.DYNAMIC_DRAW);
      target = next;
      progress = morph ? 0 : 1;
    },
    draw(time, rotation, step, daylight) {
      progress = Math.min(1, progress + step / morphSeconds);
      const mix = smoothProgress(progress);
      const scale = source.scale + (target.scale - source.scale) * mix;
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(uniform.fit, scale * fitX, scale * fitY);
      const phase = (time * .62) % (2 * Math.PI);
      gl.uniform1f(uniform.phase, phase);
      gl.uniform4fv(uniform.orbit, rotation);
      gl.uniform1f(uniform.progress, progress);
      gl.uniform1f(uniform.daylight, daylight);
      gl.uniform3f(uniform.metal,
        source.color[0] + (target.color[0] - source.color[0]) * mix,
        source.color[1] + (target.color[1] - source.color[1]) * mix,
        source.color[2] + (target.color[2] - source.color[2]) * mix);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      if (onSurface) onSurface(source.vertices, target.vertices, progress, phase, scale, rotation);
    }
  };
}
