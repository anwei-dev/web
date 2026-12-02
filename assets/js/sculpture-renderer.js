import { makeIndices, makeMesh } from './sculpture-mesh.js';

const vertexSource = `
  precision highp float;
  attribute vec3 position;
  attribute vec3 normal;
  uniform float phase;
  uniform vec4 rest;
  uniform vec4 orbit;
  uniform vec2 fit;
  varying mediump vec3 vNormal;
  varying mediump vec3 vPosition;
  varying mediump float vGrain;

  vec2 turn(vec2 p, vec2 cs) {
    return vec2(p.x * cs.x - p.y * cs.y, p.x * cs.y + p.y * cs.x);
  }
  vec3 orient(vec3 p) {
    p.yz = turn(p.yz, rest.xy);
    p.xy = turn(p.xy, rest.zw);
    p.xz = turn(p.xz, orbit.xy);
    p.yz = turn(p.yz, orbit.zw);
    return p;
  }
  void main() {
    vec3 p = position;
    vec3 n = normal;
    // A travelling torsion wave, followed by a transverse bend. Transform the
    // normal with the inverse transpose of each deformation's local Jacobian.
    float layer = 1.8 * p.z;
    float twist = .32 * (sin(layer - phase) - sin(layer));
    float slope = .576 * (cos(layer - phase) - cos(layer));
    vec2 cs = vec2(cos(twist), sin(twist));
    p.xy = turn(p.xy, cs);
    n.xy = turn(n.xy, cs);
    n.z -= slope * dot(vec2(-p.y, p.x), n.xy);

    vec2 direction = vec2(1.45, .86);
    float across = dot(p.xy, direction);
    p.z += .19 * (sin(across + phase) - sin(across));
    n.xy -= .19 * (cos(across + phase) - cos(across)) * direction * n.z;

    vGrain = position.z * 65.0 + 2.0 * sin(position.x * 3.0);
    vNormal = normalize(orient(n));
    vec3 viewPosition = orient(p);
    vPosition = viewPosition;
    const float cameraDistance = 7.5;
    gl_Position = vec4(viewPosition.xy * fit * cameraDistance, -viewPosition.z, cameraDistance - viewPosition.z);
  }
`;

const fragmentSource = `
  precision mediump float;
  uniform vec3 metal;
  varying mediump vec3 vNormal;
  varying mediump vec3 vPosition;
  varying mediump float vGrain;

  float softbox(float d) { return exp(-d * d); }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 eye = normalize(vec3(0.0, 0.0, 7.5) - vPosition);
    vec3 r = reflect(-eye, n);
    float fill = .18 + .58 * softbox((r.y - .35) / .31) + .42 * softbox((r.x + .6) / .22);
    float key = softbox((r.y + .34 + .24 * r.x) / .103);
    float edge = softbox((r.x - .51 + .12 * r.y) / .072);
    float grazing = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 3.0);
    vec3 reflection = metal * fill * (.975 + .025 * cos(vGrain));
    reflection += vec3(.81, .75, .65) * key + vec3(.58, .62, .69) * edge;
    reflection += grazing * (.065 + .06 * max(r.y, 0.0));
    gl_FragColor = vec4(reflection, 1.0);
  }
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

export function createRenderer(gl) {
  const program = gl.createProgram();
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(message);
  }
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);
  const vertices = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  for (const [name, offset] of [['position', 0], ['normal', 12]]) {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 24, offset);
  }
  const indices = makeIndices();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  const count = indices.length;
  const uniform = {};
  for (const name of ['phase', 'rest', 'orbit', 'fit', 'metal']) {
    uniform[name] = gl.getUniformLocation(program, name);
  }
  let scale = 1;
  return {
    setPlate(plate) {
      const mesh = makeMesh(plate);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      gl.uniform4fv(uniform.rest, mesh.rest);
      gl.uniform3fv(uniform.metal, mesh.color);
      scale = .94 / (mesh.radius + .12);
    },
    draw(time, yaw, pitch) {
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      const smaller = Math.min(width, height);
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(uniform.fit, scale * smaller / width, scale * smaller / height);
      gl.uniform1f(uniform.phase, (time * .62) % (2 * Math.PI));
      gl.uniform4f(uniform.orbit, Math.cos(yaw), -Math.sin(yaw), Math.cos(pitch), Math.sin(pitch));
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    }
  };
}
