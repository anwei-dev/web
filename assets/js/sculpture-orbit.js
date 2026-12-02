// Relative units: a hand couples more strongly to the sculpture than air does.
// Angular momentum is conserved when the interpolated exhibit changes inertia.
const contactFriction = 18;
const airFriction = 2.7;
const displaySpin = .14;

export class SculptureOrbit {
  constructor() {
    this.rotation = new Float32Array([0, 0, 0, 1]);
    this.inertia = 1;
    this.horizontalMomentum = 0;
    this.verticalMomentum = 0;
    this.handled = false;
    this.drag = null;
    this.lastTime = null;
    this.reduced = false;
  }

  turn(horizontal, vertical) {
    const angle = Math.hypot(horizontal, vertical);
    if (!angle) return;
    // Apply a screen-space rotation to the current pose, including after a full flip.
    const scale = Math.sin(angle / 2) / angle;
    const dx = vertical * scale, dy = horizontal * scale, dw = Math.cos(angle / 2);
    const [x, y, z, w] = this.rotation;
    const rx = dw*x + dx*w + dy*z;
    const ry = dw*y + dy*w - dx*z;
    const rz = dw*z + dx*y - dy*x;
    const rw = dw*w - dx*x - dy*y;
    const norm = Math.hypot(rx, ry, rz, rw);
    this.rotation.set([rx/norm, ry/norm, rz/norm, rw/norm]);
  }

  advance(now) {
    const seconds = this.lastTime === null ? 0 : Math.max(0, now - this.lastTime) / 1000;
    this.lastTime = Math.max(this.lastTime ?? now, now);
    if (!seconds || (this.reduced && !this.drag)) return;
    if (!this.handled) {
      this.turn(displaySpin * seconds, 0);
      return;
    }
    // I * dω/dt = -friction * ω between input samples; integrate the decay exactly.
    const friction = this.drag ? contactFriction : airFriction;
    const lost = -Math.expm1(-friction * seconds / this.inertia);
    this.turn(this.horizontalMomentum * lost / friction, this.verticalMomentum * lost / friction);
    this.horizontalMomentum *= 1 - lost;
    this.verticalMomentum *= 1 - lost;
  }

  grab(event, shortSide) {
    this.advance(event.timeStamp);
    if (!this.handled && !this.reduced) this.horizontalMomentum = displaySpin * this.inertia;
    this.handled = true;
    this.drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp,
      sensitivity: 4.8 / Math.max(1, shortSide)
    };
  }

  track(event) {
    const hand = this.drag;
    if (hand?.id !== event.pointerId) return;
    this.advance(event.timeStamp);
    const dx = (event.clientX - hand.x) * hand.sensitivity;
    const dy = (event.clientY - hand.y) * hand.sensitivity;
    if (!dx && !dy) return;
    // Distribute this hand impulse over its sample interval. After a stationary
    // hold, only the most recent interval represents movement.
    const seconds = Math.min(.075, Math.max(0, event.timeStamp - hand.time) / 1000);
    const response = contactFriction * seconds / this.inertia;
    const carried = response > 0 ? -Math.expm1(-response) / response : 1;
    this.turn(dx * (1 - carried), dy * (1 - carried));
    this.horizontalMomentum += contactFriction * dx * carried;
    this.verticalMomentum += contactFriction * dy * carried;
    hand.x = event.clientX;
    hand.y = event.clientY;
    hand.time = event.timeStamp;
  }

  release(event) {
    if (this.drag?.id !== event.pointerId) return;
    if (event.type === 'pointerup') this.track(event);
    if (event.type !== 'pointerup' || this.reduced) this.stop();
    this.drag = null;
  }

  stop() {
    this.horizontalMomentum = this.verticalMomentum = 0;
    this.drag = null;
  }

  get coasting() {
    return this.handled && Math.hypot(this.horizontalMomentum, this.verticalMomentum) / this.inertia > .06;
  }
}
