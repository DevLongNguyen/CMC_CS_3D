(function (global) {
  'use strict';

  function initCmccsControls({ THREE, camera, controls, canvas }) {
    if (!THREE || !camera || !controls || !canvas) {
      throw new Error('initCmccsControls requires { THREE, camera, controls, canvas }');
    }

    // 1. Separate Label Filters (Building / Other / Camera)
    const labelsRoot = document.getElementById('labels');
    const toggleBuilding = document.getElementById('toggle-labels-building');
    const toggleOther = document.getElementById('toggle-labels-other');
    const toggleCam = document.getElementById('toggle-labels-cam');

    function syncLabelGroupClasses() {
      if (!labelsRoot) return;
      if (toggleBuilding) labelsRoot.classList.toggle('hide-lab-building', !toggleBuilding.checked);
      if (toggleOther) labelsRoot.classList.toggle('hide-lab-other', !toggleOther.checked);
      if (toggleCam) labelsRoot.classList.toggle('hide-lab-cam', !toggleCam.checked);
    }

    if (toggleBuilding) toggleBuilding.addEventListener('change', syncLabelGroupClasses);
    if (toggleOther) toggleOther.addEventListener('change', syncLabelGroupClasses);
    if (toggleCam) toggleCam.addEventListener('change', syncLabelGroupClasses);
    syncLabelGroupClasses();

    // 2. Mobile Responsive Drawer Toolbar
    const mobTabBtns = document.querySelectorAll('.mob-tab-btn');
    const mobPanelIds = ['header-panel', 'controls-panel', 'legend-panel', 'guide-panel'];

    function closeMobilePanels() {
      mobPanelIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove('mob-open');
      });
      mobTabBtns.forEach(b => b.classList.remove('active'));
    }

    mobTabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-panel');
        const targetEl = document.getElementById(targetId);
        if (!targetEl) return;
        const isOpen = targetEl.classList.contains('mob-open');
        closeMobilePanels();
        const camInfo = document.getElementById('cam-info-panel');
        if (camInfo && window.innerWidth <= 1024) camInfo.style.display = 'none';
        if (!isOpen) {
          targetEl.classList.add('mob-open');
          if (targetId === 'guide-panel') targetEl.open = true;
          btn.classList.add('active');
        }
      });
    });

    canvas.addEventListener('pointerdown', () => {
      if (window.innerWidth <= 1024) closeMobilePanels();
    });

    // 3. Keyboard Navigation (4 Arrow keys + W/S + Shift boost)
    const keyState = new Set();
    const moveForwardVec = new THREE.Vector3();
    const moveRightVec = new THREE.Vector3();
    const moveUpVec = new THREE.Vector3(0, 1, 0);
    const camUpVec = new THREE.Vector3();
    const moveDeltaVec = new THREE.Vector3();
    let lastMoveTime = performance.now();
    let isShiftHeld = false;

    function isInputTarget(target) {
      if (!target) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    }

    function getMoveAction(e) {
      switch (e.code) {
        case 'ArrowUp':    return 'forward';
        case 'ArrowDown':  return 'backward';
        case 'ArrowLeft':  return 'left';
        case 'ArrowRight': return 'right';
        case 'KeyW':       return 'up';
        case 'KeyS':       return 'down';
      }
      const k = (e.key || '').toLowerCase();
      if (k === 'w') return 'up';
      if (k === 's') return 'down';
      return null;
    }

    window.addEventListener('keydown', e => {
      isShiftHeld = !!e.shiftKey;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isInputTarget(e.target) && e.target.type !== 'checkbox') return;
      const action = getMoveAction(e);
      if (!action) return;
      if (e.code && e.code.startsWith('Arrow')) e.preventDefault();
      keyState.add(action);
    });

    window.addEventListener('keyup', e => {
      isShiftHeld = !!e.shiftKey;
      const action = getMoveAction(e);
      if (action) keyState.delete(action);
    });

    function clearKeys() {
      keyState.clear();
      isShiftHeld = false;
    }

    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearKeys();
    });

    function update(now) {
      const dt = Math.min((now - lastMoveTime) / 1000, 0.05);
      lastMoveTime = now;
      if (keyState.size === 0) return;

      const forwardInput = (keyState.has('forward') ? 1 : 0) - (keyState.has('backward') ? 1 : 0);
      const rightInput   = (keyState.has('right') ? 1 : 0) - (keyState.has('left') ? 1 : 0);
      const upInput      = (keyState.has('up') ? 1 : 0) - (keyState.has('down') ? 1 : 0);
      if (!forwardInput && !rightInput && !upInput) return;

      const dist = camera.position.distanceTo(controls.target);
      const baseSpeed = Math.max(14, Math.min(85, dist * 0.45));
      const speed = baseSpeed * (isShiftHeld ? 2.4 : 1);

      if (forwardInput || rightInput) {
        camera.getWorldDirection(moveForwardVec);
        moveForwardVec.y = 0;
        if (moveForwardVec.lengthSq() < 1e-5) {
          camUpVec.set(0, 1, 0).applyQuaternion(camera.quaternion);
          moveForwardVec.set(camUpVec.x, 0, camUpVec.z);
        }
        if (moveForwardVec.lengthSq() < 1e-6) {
          moveForwardVec.set(0, 0, -1);
        } else {
          moveForwardVec.normalize();
        }
        moveRightVec.crossVectors(moveForwardVec, moveUpVec).normalize();

        moveDeltaVec
          .set(0, 0, 0)
          .addScaledVector(moveForwardVec, forwardInput)
          .addScaledVector(moveRightVec, rightInput);
        if (moveDeltaVec.lengthSq() > 0) {
          moveDeltaVec.normalize().multiplyScalar(speed * dt);
          camera.position.add(moveDeltaVec);
          controls.target.add(moveDeltaVec);
        }
      }

      if (upInput) {
        const dx = camera.position.x - controls.target.x;
        const dz = camera.position.z - controls.target.z;
        const horizDist = Math.hypot(dx, dz);
        const maxPolar = (typeof controls.maxPolarAngle === 'number') ? controls.maxPolarAngle : (Math.PI / 2 - 0.02);
        const minDist = (typeof controls.minDistance === 'number') ? controls.minDistance : 8;
        const maxDist = (typeof controls.maxDistance === 'number' && isFinite(controls.maxDistance)) ? controls.maxDistance : 320;

        const minPolarDy = horizDist * (Math.cos(maxPolar) / Math.max(0.001, Math.sin(maxPolar))) + 0.2;
        const minDistDy = horizDist < minDist ? Math.sqrt(minDist * minDist - horizDist * horizDist) + 0.2 : 0;
        const minCamY = controls.target.y + Math.max(1.0, minPolarDy, minDistDy);
        const maxCamY = horizDist < maxDist
          ? controls.target.y + Math.sqrt(Math.max(1, maxDist * maxDist - horizDist * horizDist)) - 0.5
          : camera.position.y;

        const stepY = upInput * speed * 0.85 * dt;
        if (upInput > 0) {
          camera.position.y = Math.min(Math.max(camera.position.y, maxCamY), camera.position.y + stepY);
        } else {
          camera.position.y = Math.max(Math.min(camera.position.y, minCamY), camera.position.y + stepY);
        }
      }
    }

    return { update };
  }

  global.initCmccsControls = initCmccsControls;
})(window);
