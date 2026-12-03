// A signed distance in grid cells. Negative distances are inside the silhouette.
export class ParticleMask {
  constructor(width, height = width) {
    this.width = width;
    this.height = height;
    this.solid = new Uint8Array(width * height);
    this.distance = new Float32Array(width * height);
  }

  rebuild() {
    const {width: w, height: h, solid, distance: d} = this;
    const far = w + h;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const s = solid[i];
        const edge = s !== (x ? solid[i - 1] : 0) || s !== (x + 1 < w ? solid[i + 1] : 0)
          || s !== (y ? solid[i - w] : 0) || s !== (y + 1 < h ? solid[i + w] : 0);
        d[i] = edge ? .5 : far;
      }
    }
    // Two chamfer passes propagate the distance from either side of an edge.
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        if (x) d[i] = Math.min(d[i], d[i - 1] + 1);
        if (y) d[i] = Math.min(d[i], d[i - w] + 1,
          x ? d[i - w - 1] + Math.SQRT2 : far, x + 1 < w ? d[i - w + 1] + Math.SQRT2 : far);
      }
    }
    for (let y = h - 1, i = d.length - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--, i--) {
        if (x + 1 < w) d[i] = Math.min(d[i], d[i + 1] + 1);
        if (y + 1 < h) d[i] = Math.min(d[i], d[i + w] + 1,
          x ? d[i + w - 1] + Math.SQRT2 : far, x + 1 < w ? d[i + w + 1] + Math.SQRT2 : far);
      }
    }
    for (let i = 0; i < d.length; i++) if (solid[i]) d[i] = -d[i];
  }

  sample(x, y) {
    const {width, height, distance} = this;
    x = Math.max(0, Math.min(width - 1, x));
    y = Math.max(0, Math.min(height - 1, y));
    const col = Math.floor(x), row = Math.floor(y), i = row * width + col;
    const right = Math.min(col + 1, width - 1) - col;
    const below = row + 1 < height ? width : 0;
    const tx = x - col, ty = y - row;
    const top = distance[i] + tx * (distance[i + right] - distance[i]);
    const bottom = distance[i + below] + tx * (distance[i + below + right] - distance[i + below]);
    return top + ty * (bottom - top);
  }
}
