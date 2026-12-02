// The grip and the coast use separate damping rates, both scaled by material inertia.
const contactFriction = 18;
const airFriction = 1.1;
const displaySpin = .14;
const minimumCoastSpeed = 7 * Math.PI / 180;

export class SculptureOrbit {
  constructor() {
    this.rotation = new Float32Array([0, 0, 0, 1]);
    this.inertia = 1;
    this.speed = 0;
    this.horizontalAxis = 1;
    this.verticalAxis = 0;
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
    if (!this.speed) return;
    // Dampen only the speed above the floor. The release axis remains fixed,
    // even if the next exhibit changes the inertia during the coast.
    const floor = this.drag ? 0 : minimumCoastSpeed;
    const rate = (this.drag ? contactFriction : airFriction) / this.inertia;
    const lost = -Math.expm1(-rate * seconds);
    const excess = this.speed - floor;
    const travel = floor * seconds + excess * lost / rate;
    this.turn(this.horizontalAxis * travel, this.verticalAxis * travel);
    this.speed = floor + excess * (1 - lost);
  }

  grab(event, shortSide) {
    this.advance(event.timeStamp);
    if (!this.handled && !this.reduced) this.speed = displaySpin;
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
    const rate = contactFriction / this.inertia;
    const response = rate * seconds;
    const carried = response > 0 ? -Math.expm1(-response) / response : 1;
    this.turn(dx * (1 - carried), dy * (1 - carried));
    const vx = this.horizontalAxis * this.speed + rate * dx * carried;
    const vy = this.verticalAxis * this.speed + rate * dy * carried;
    this.speed = Math.hypot(vx, vy);
    if (this.speed > 0) {
      this.horizontalAxis = vx / this.speed;
      this.verticalAxis = vy / this.speed;
    }
    hand.x = event.clientX;
    hand.y = event.clientY;
    hand.time = event.timeStamp;
  }

  release(event) {
    if (this.drag?.id !== event.pointerId) return;
    if (event.type === 'pointerup') this.track(event);
    if (event.type === 'pointerup' && !this.reduced) this.speed = Math.max(this.speed, minimumCoastSpeed);
    else this.stop();
    this.drag = null;
  }

  stop() {
    this.speed = 0;
    this.drag = null;
  }

  get coasting() {
    return this.handled && this.speed > minimumCoastSpeed + .06;
  }
}
