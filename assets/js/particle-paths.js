// Flood along clear passages. Use distance along those passages both to space
// destinations apart and to steer each mote around the intervening obstacles.
export function planPaths(motes, width, height, blocked) {
  const spacing = Math.max(22, Math.sqrt(width * height / 1400));
  const cols = Math.ceil(width / spacing), rows = Math.ceil(height / spacing);
  const w = width / cols, h = height / rows, size = cols * rows;
  const x = i => (i % cols + .5) * w;
  const y = i => (Math.floor(i / cols) + .5) * h;
  const links = Array.from({length:size}, () => []);
  const open = [];
  const free = new Uint8Array(size);
  function connect(a, b) {
    if (!free[b] || blocked((x(a)+x(b))/2, (y(a)+y(b))/2)) return;
    links[a].push(b);
    links[b].push(a);
  }
  for (let i = 0; i < size; i++) {
    if (blocked(x(i), y(i))) continue;
    free[i] = 1;
    open.push(i);
    if (i % cols) connect(i, i-1);
    if (i >= cols) connect(i, i-cols);
  }
  if (!open.length) return;
  const starts = motes.map(p => {
    let best = Infinity, node;
    for (const i of open) {
      const d = (x(i)-p.x)**2 + (y(i)-p.y)**2;
      if (d < best) { best = d; node = i; }
    }
    return node;
  });
  const spacingDistance = new Float32Array(size).fill(Infinity);
  const parent = new Int32Array(size), queue = new Int32Array(size), distance = new Float32Array(size);
  const candidates = new Set(open);
  // Start each disconnected component near a resident mote. Components with
  // no resident motes have no reachable destinations on this pass.
  while (starts.some(i => i >= 0)) {
    let target = starts.find(i => i >= 0 && spacingDistance[i] === Infinity);
    if (target === undefined) {
      let best = -1;
      for (const i of candidates) {
        if (Number.isFinite(spacingDistance[i]) && spacingDistance[i] > best) {
          target = i; best = spacingDistance[i];
        }
      }
    }
    if (target === undefined) target = starts.find(i => i >= 0);
    parent.fill(-1);
    parent[target] = target;
    queue[0] = target;
    distance[target] = 0;
    let tail = 1;
    for (let k = 0; k < tail; k++) {
      const i = queue[k];
      spacingDistance[i] = Math.min(spacingDistance[i], distance[i]);
      for (const next of links[i]) if (parent[next] < 0) {
        parent[next] = i;
        distance[next] = distance[i] + 1;
        queue[tail++] = next;
      }
    }
    let chosen = -1, best = Infinity;
    starts.forEach((i,k) => {
      if (i >= 0 && parent[i] >= 0 && distance[i] < best) { chosen = k; best = distance[i]; }
    });
    if (chosen < 0) {
      for (let k = 0; k < tail; k++) candidates.delete(queue[k]);
      continue;
    }
    const path = [];
    for (let i = starts[chosen]; ; i = parent[i]) {
      path.push({x:x(i), y:y(i)});
      if (i === target) break;
    }
    const p = motes[chosen];
    p.path = path;
    p.waypoint = 0;
    p.home = path[path.length-1];
    starts[chosen] = -1;
    candidates.delete(target);
  }
}
