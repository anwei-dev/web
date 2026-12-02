export function bindGestures(root, orbit, invalidate, activityChanged) {
  const stage = root.querySelector('.model-stage');
  const grip = stage.querySelector('.model-grip');
  const surround = root.closest('.stage') || stage;
  let outer = null;

  grip.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || outer) return;
    orbit.grab(event, Math.min(stage.clientWidth, stage.clientHeight));
    grip.setPointerCapture(event.pointerId);
    grip.classList.add('held');
    activityChanged();
  });
  grip.addEventListener('pointermove', event => {
    if (orbit.drag?.id !== event.pointerId) return;
    orbit.track(event);
    invalidate();
  });
  function finishGrip(event) {
    if (orbit.drag?.id !== event.pointerId) return;
    orbit.release(event);
    grip.classList.remove('held');
    activityChanged();
  }
  grip.addEventListener('pointerup', finishGrip);
  grip.addEventListener('pointercancel', finishGrip);
  grip.addEventListener('lostpointercapture', finishGrip);

  grip.addEventListener('keydown', event => {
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
    if (grip.hidden || outer || orbit.drag || !event.isPrimary || event.button !== 0) return;
    if (grip.contains(event.target) || event.target.closest('a,button,input,textarea,select')) return;
    outer = {id: event.pointerId, type: event.pointerType, y: event.clientY, scroll: window.scrollY};
    stage.classList.add('show-guide');
    // Touch panning belongs to the browser here. Mouse users can also pull the page.
    if (event.pointerType === 'mouse') {
      event.preventDefault();
      surround.setPointerCapture(event.pointerId);
    }
    activityChanged();
  });
  surround.addEventListener('pointermove', event => {
    if (outer?.id !== event.pointerId || event.pointerType !== 'mouse') return;
    if (Math.abs(event.clientY - outer.y) >= 4)
      window.scrollTo({top: outer.scroll + outer.y - event.clientY, behavior: 'instant'});
  });
  // Native panning cancels the pointer stream before the finger is lifted.
  // Observe touch completion passively to keep the guide visible during that pan.
  surround.addEventListener('touchstart', event => {
    if (outer?.type === 'touch' && outer.touchId === undefined)
      outer.touchId = event.changedTouches[0].identifier;
  }, {passive: true});
  function clearOuter() {
    if (!outer) return;
    const id = outer.id;
    outer = null;
    stage.classList.remove('show-guide');
    if (surround.hasPointerCapture(id)) surround.releasePointerCapture(id);
  }
  function finishOuter(event) {
    if (outer?.id !== event.pointerId) return;
    if (outer.touchId !== undefined && event.type !== 'pointerup') return;
    clearOuter();
    activityChanged();
  }
  function finishNativeTouch(event) {
    if (outer?.touchId === undefined) return;
    if (Array.from(event.changedTouches).some(touch => touch.identifier === outer.touchId)) {
      clearOuter();
      activityChanged();
    }
  }
  window.addEventListener('pointerup', finishOuter);
  window.addEventListener('pointercancel', finishOuter);
  window.addEventListener('touchend', finishNativeTouch, {passive: true, capture: true});
  window.addEventListener('touchcancel', finishNativeTouch, {passive: true, capture: true});
  surround.addEventListener('lostpointercapture', finishOuter);

  return {
    get held() { return Boolean(outer || orbit.drag); },
    cancel() {
      clearOuter();
      if (!orbit.drag) return;
      const id = orbit.drag.id;
      orbit.stop();
      grip.classList.remove('held');
      if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    }
  };
}
