export function bindGestures(root, orbit, invalidate, activityChanged, switchExhibit, signal) {
  const stage = root.querySelector('.model-stage');
  const canvas = stage.querySelector('.model-surface');
  const grip = stage.querySelector('.model-grip');
  const surround = root.closest('.stage') || stage;
  const tapInterval = 450;
  let press = null;
  let lastTap = null;
  let outer = null;

  function distance(point, event) {
    return Math.hypot(point.x - event.clientX, point.y - event.clientY);
  }

  grip.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || outer || press) return;
    press = {id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, moved: false};
    if (!canvas.hidden) {
      orbit.grab(event, Math.min(stage.clientWidth, stage.clientHeight));
      grip.classList.add('held');
    }
    grip.setPointerCapture(event.pointerId);
    activityChanged();
  });
  grip.addEventListener('pointermove', event => {
    if (press?.id !== event.pointerId) return;
    if (distance(press, event) > 8) press.moved = true;
    if (!orbit.drag) return;
    orbit.track(event);
    invalidate();
  });
  function finishGrip(event) {
    if (press?.id !== event.pointerId) return;
    const tap = event.type === 'pointerup' && !press.moved && distance(press, event) <= 8
      && event.timeStamp - press.time <= tapInterval;
    press = null;
    orbit.release(event);
    grip.classList.remove('held');
    if (switchExhibit && tap) {
      if (lastTap?.type === event.pointerType && event.timeStamp - lastTap.time <= tapInterval
          && distance(lastTap, event) <= 24) {
        lastTap = null;
        switchExhibit();
        return;
      }
      lastTap = {type: event.pointerType, time: event.timeStamp, x: event.clientX, y: event.clientY};
    } else {
      lastTap = null;
    }
    activityChanged();
  }
  grip.addEventListener('pointerup', finishGrip);
  grip.addEventListener('pointercancel', finishGrip);
  grip.addEventListener('lostpointercapture', finishGrip);

  grip.addEventListener('keydown', event => {
    if (event.key === 'Enter' && switchExhibit) {
      event.preventDefault();
      if (!event.repeat) switchExhibit();
      return;
    }
    if (canvas.hidden) return;
    const steps = { ArrowLeft: [-.18, 0], ArrowRight: [.18, 0], ArrowUp: [0, -.18], ArrowDown: [0, .18] };
    if (!steps[event.key] && event.key !== 'Home') return;
    event.preventDefault();
    orbit.stop();
    orbit.handled = true;
    if (event.key === 'Home') orbit.rotation.set([0, 0, 0, 1]);
    else orbit.turn(...steps[event.key]);
    activityChanged();
  });

  surround.addEventListener('pointerdown', event => {
    if (canvas.hidden || outer || press || !event.isPrimary || event.button !== 0 || event.pointerType !== 'mouse') return;
    if (grip.contains(event.target) || event.target.closest('a,button,input,textarea,select')) return;
    lastTap = null;
    outer = {id: event.pointerId, y: event.clientY, scroll: window.scrollY};
    event.preventDefault();
    surround.setPointerCapture(event.pointerId);
    activityChanged();
  });
  surround.addEventListener('pointermove', event => {
    if (outer?.id !== event.pointerId) return;
    if (Math.abs(event.clientY - outer.y) >= 4)
      window.scrollTo({top: outer.scroll + outer.y - event.clientY, behavior: 'instant'});
  });
  function clearOuter() {
    if (!outer) return;
    const id = outer.id;
    outer = null;
    if (surround.hasPointerCapture(id)) surround.releasePointerCapture(id);
  }
  function finishOuter(event) {
    if (outer?.id !== event.pointerId) return;
    clearOuter();
    activityChanged();
  }
  window.addEventListener('pointerup', finishOuter, {signal});
  window.addEventListener('pointercancel', finishOuter, {signal});
  surround.addEventListener('lostpointercapture', finishOuter);

  return {
    get held() { return Boolean(outer || press); },
    cancel() {
      clearOuter();
      lastTap = null;
      if (!press) return;
      const id = press.id;
      press = null;
      orbit.stop();
      grip.classList.remove('held');
      if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    }
  };
}
