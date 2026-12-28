// Shared persistent camera preview PiP across the menu and every game.
// Optional LED Track detects a bright red LED and forwards normalized (0..1) coords.
const Camera = (() => {
  const pip = document.getElementById('cam-pip');
  const video = document.getElementById('cam-video');
  const msg = document.getElementById('pip-msg');
  const statusEl = document.getElementById('pip-status');
  const reticle = document.getElementById('pip-reticle');
  const trackBtn = document.getElementById('pip-track');
  const sizeBtn = document.getElementById('pip-size');
  const closeBtn = document.getElementById('pip-close');
  const camBtn = document.getElementById('cambtn');
  const camDot = document.getElementById('cam-dot');
  const camLabel = document.getElementById('cam-label');

  const work = document.createElement('canvas');
  work.width = 320;
  work.height = 200;
  const wctx = work.getContext('2d', { willReadFrequently: true });

  let stream = null;
  let active = false;
  let tracking = false;
  let rafId = 0;
  let sx = 0.5, sy = 0.5;
  let onLed = () => {};

  function syncUi() {
    pip.hidden = !active;
    camBtn.classList.toggle('active', active);
    camDot.className = active ? 'dot dot-live' : 'dot dot-dim';
    camLabel.textContent = active ? 'Cam Live' : 'Camera';
    trackBtn.classList.toggle('active', tracking);
    statusEl.textContent = tracking ? 'LED TRACK' : 'CAM LIVE';
    if (!tracking) reticle.hidden = true;
  }

  function showError(text) {
    msg.textContent = text;
    msg.hidden = false;
    statusEl.textContent = 'CAM ERROR';
  }

  // Finds the brightest red blob. A bright LED often washes out to a pale core with a red halo, so the
  // thresholds are loose, the strongest red pixel is the anchor, and only pixels near it are averaged
  // (so a red shirt elsewhere in the picture does not drag the reticle away).
  function detectLed() {
    if (!active || !tracking) return;
    if (video.readyState >= 2) {
      wctx.drawImage(video, 0, 0, work.width, work.height);
      const data = wctx.getImageData(0, 0, work.width, work.height).data;
      const hits = [];
      let best = null;
      for (let y = 0; y < work.height; y++) {
        for (let x = 0; x < work.width; x++) {
          const i = (y * work.width + x) * 4;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const redLead = r - Math.max(g, b);
          if (r > 150 && redLead > 45) {
            const w = redLead * (r / 255) + (r > 235 ? 40 : 0);
            hits.push(x, y, w);
            if (!best || w > best.w) best = { x, y, w };
          }
        }
      }
      let found = false;
      if (best && hits.length >= 3 * 3) {
        let sumX = 0, sumY = 0, sumW = 0;
        for (let k = 0; k < hits.length; k += 3) {
          if (Math.abs(hits[k] - best.x) > 18 || Math.abs(hits[k + 1] - best.y) > 18) continue;
          sumX += hits[k] * hits[k + 2];
          sumY += hits[k + 1] * hits[k + 2];
          sumW += hits[k + 2];
        }
        if (sumW > 60) {
          found = true;
          const tx = (work.width - 1 - sumX / sumW) / work.width;   // mirrored to match the preview
          const ty = (sumY / sumW) / work.height;
          sx += (tx - sx) * 0.5;
          sy += (ty - sy) * 0.5;
          reticle.hidden = false;
          reticle.style.left = `${sx * 100}%`;
          reticle.style.top = `${sy * 100}%`;
          onLed({ detected: true, x: sx, y: sy });
        }
      }
      if (!found) {
        reticle.hidden = true;
        onLed({ detected: false, x: sx, y: sy });
      }
    }
    rafId = requestAnimationFrame(detectLed);
  }

  async function start() {
    active = true;
    msg.hidden = true;
    syncUi();
    if (stream) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      showError('Camera not available in this browser.');
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 400 } },
        audio: false,
      });
      video.srcObject = stream;
      await video.play().catch(() => {});
      setTracking(true);   // follow the bright red LED as soon as the camera is on
    } catch (err) {
      showError(`Camera blocked (${err.name || err.message}). Allow permission and retry.`);
    }
  }

  function stop() {
    active = false;
    tracking = false;
    cancelAnimationFrame(rafId);
    onLed({ detected: false, x: sx, y: sy });
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
    }
    syncUi();
  }

  function toggle() {
    if (active) stop();
    else start();
  }

  function setTracking(on) {
    tracking = !!on;
    cancelAnimationFrame(rafId);
    if (tracking && active) rafId = requestAnimationFrame(detectLed);
    else onLed({ detected: false, x: sx, y: sy });
    syncUi();
  }

  // Allow dragging the PiP by its header
  const head = pip.querySelector('.pip-head');
  let drag = null;
  head.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const rect = pip.getBoundingClientRect();
    const stageRect = pip.parentElement.getBoundingClientRect();
    drag = { dx: e.clientX - rect.left, dy: e.clientY - rect.top, stageRect };
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const left = Math.max(8, Math.min(drag.stageRect.width - pip.offsetWidth - 8, e.clientX - drag.stageRect.left - drag.dx));
    const top = Math.max(8, Math.min(drag.stageRect.height - pip.offsetHeight - 8, e.clientY - drag.stageRect.top - drag.dy));
    pip.style.left = `${left}px`;
    pip.style.top = `${top}px`;
    pip.style.right = 'auto';
    pip.style.bottom = 'auto';
  });
  head.addEventListener('pointerup', () => { drag = null; });
  head.addEventListener('pointercancel', () => { drag = null; });

  camBtn.addEventListener('click', toggle);
  closeBtn.addEventListener('click', stop);
  sizeBtn.addEventListener('click', () => pip.classList.toggle('large'));
  trackBtn.addEventListener('click', () => setTracking(!tracking));

  syncUi();
  return {
    get active() { return active; },
    get tracking() { return tracking; },
    set onLed(fn) { onLed = fn; },
    start,
    stop,
    toggle,
    setTracking,
  };
})();
