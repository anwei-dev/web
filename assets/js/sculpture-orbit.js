const maxDragSpeed = 150 * Math.PI / 180;
const idleSpeed = .14;
const friction = 3.8;
const limitPitch = angle => Math.max(-Math.PI / 2, Math.min(Math.PI / 2, angle));

export class SculptureOrbit {
  constructor() {
    this.yaw = 0;
    this.pitch = 0;
    this.drag = null;
    this.velocityX = idleSpeed;
    this.velocityY = 0;
  }

  turn(dx, dy) {
    this.yaw = (this.yaw + dx) % (2 * Math.PI);
    this.pitch = limitPitch(this.pitch + dy);
  }

  grab(event, shortSide) {
    this.velocityX = this.velocityY = 0;
    this.drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp,
      sensitivity: 4.8 / Math.max(1, shortSide), sampled: false
    };
  }

  track(event) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    const elapsed = (event.timeStamp - drag.time) / 1000;
    const dt = Math.min(.05, elapsed);
    const dx = (event.clientX - drag.x) * drag.sensitivity;
    const dy = (event.clientY - drag.y) * drag.sensitivity;
    const distance = Math.hypot(dx, dy);
    if (dt <= 0 || distance === 0) return;

    // Cap the length of the angular displacement, including diagonal gestures.
    // Excess displacement is discarded rather than queued after a fast swipe.
    const scale = Math.min(1, maxDragSpeed * dt / distance);
    const oldPitch = this.pitch;
    this.turn(dx * scale, dy * scale);
    const gain = drag.sampled && elapsed < .12 ? 1 - Math.exp(-dt * 32) : 1;
    this.velocityX += gain * (dx * scale / dt - this.velocityX);
    this.velocityY += gain * ((this.pitch - oldPitch) / dt - this.velocityY);
    drag.sampled = true;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.time = event.timeStamp;
  }

  release(event, allowCoast) {
    if (this.drag?.id !== event.pointerId) return;
    const sinceMove = Math.max(0, event.timeStamp - this.drag.time) / 1000;
    const tail = allowCoast && sinceMove < .14 ? Math.exp(-sinceMove * 10) : 0;
    this.velocityX *= tail;
    this.velocityY *= tail;
    this.drag = null;
  }

  stop() {
    this.drag = null;
    this.velocityX = this.velocityY = 0;
  }

  get coasting() {
    return Math.hypot(this.velocityX - idleSpeed, this.velocityY) > .07;
  }

  advance(dt) {
    // Integrate exponential friction exactly, including its return to the slow gallery orbit.
    const decay = Math.exp(-friction * dt);
    const travel = (1 - decay) / friction;
    this.turn(idleSpeed * dt + (this.velocityX - idleSpeed) * travel, this.velocityY * travel);
    this.velocityX = idleSpeed + (this.velocityX - idleSpeed) * decay;
    this.velocityY = Math.abs(this.pitch) >= Math.PI / 2 ? 0 : this.velocityY * decay;
  }
}
