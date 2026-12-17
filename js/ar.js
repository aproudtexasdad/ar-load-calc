// AR measuring through WebXR (Chrome on ARCore Android devices).
//
// One session measures one room: tap the floor corners, close the outline,
// optionally tap the top of a wall for ceiling height, then tap two opposite
// corners of each window. Everything stays in one coordinate frame, so each
// window can be matched to the wall it sits on — that is how windows get their
// compass direction without the tech picking it.

import * as THREE from 'three';

const FT = 3.28084;

export async function arSupported() {
  try {
    return !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-ar'));
  } catch { return false; }
}

export function measureRoom(overlay) {
  return new Promise(async (resolve, reject) => {
    const ui = overlay;
    ui.innerHTML = `
      <div class="ar-top"><div id="arMsg">Move the tablet slowly over the floor until the ring appears.</div>
      <div id="arStat"></div></div>
      <div class="ar-bar" id="arBar"></div>`;
    ui.hidden = false;
    const msg = ui.querySelector('#arMsg'), stat = ui.querySelector('#arStat'), bar = ui.querySelector('#arBar');
    // Taps on buttons must not also count as a measuring tap.
    bar.addEventListener('beforexrselect', (e) => e.preventDefault());

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    document.body.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2));

    const reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.08, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    reticle.matrixAutoUpdate = false;
    reticle.visible = false;
    scene.add(reticle);

    const dotGeo = new THREE.SphereGeometry(0.025, 16, 8);
    const dot = (p, color = 0xf97316) => {
      const m = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color }));
      m.position.copy(p); scene.add(m); return m;
    };
    let lineObj = null;
    const drawOutline = () => {
      if (lineObj) scene.remove(lineObj);
      if (corners.length < 2) return;
      const pts = [...corners, ...(closed ? [corners[0]] : [])];
      lineObj = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0xf97316 }));
      scene.add(lineObj);
    };

    let session;
    try {
      session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay'],
        domOverlay: { root: ui }
      });
    } catch (e) {
      cleanup();
      return reject(new Error('Could not start AR on this device: ' + e.message));
    }
    renderer.xr.setSession(session);
    const viewer = await session.requestReferenceSpace('viewer');
    const hitSource = await session.requestHitTestSource({ space: viewer });

    // ---- state ----
    let step = 'corners';           // corners → height → windows
    const corners = [], markers = [];
    let closed = false, floorY = null, height = null;
    const windows = [];             // { a: Vector3, b: Vector3 }
    let pendingCorner = null, pendingMarker = null;
    const hit = new THREE.Vector3();
    let hasHit = false;

    const buttons = (list) => {
      bar.innerHTML = '';
      for (const [label, fn, cls] of list) {
        const b = document.createElement('button');
        b.textContent = label; if (cls) b.className = cls;
        b.onclick = fn; bar.appendChild(b);
      }
    };

    const ft = (m) => (m * FT).toFixed(1);
    // Does the outline (closed back to the start) cross itself?
    const crosses = () => {
      const P = corners, n = P.length;
      const hit = (a, b, c, d) => {
        const r = { x: b.x - a.x, z: b.z - a.z }, q = { x: d.x - c.x, z: d.z - c.z };
        const den = r.x * q.z - r.z * q.x; if (Math.abs(den) < 1e-9) return false;
        const t = ((c.x - a.x) * q.z - (c.z - a.z) * q.x) / den, u = ((c.x - a.x) * r.z - (c.z - a.z) * r.x) / den;
        return t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999;
      };
      for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        if (hit(P[i], P[(i + 1) % n], P[j], P[(j + 1) % n])) return true;
      }
      return false;
    };
    const area = () => {
      let a = 0;
      for (let i = 0; i < corners.length; i++) {
        const p = corners[i], q = corners[(i + 1) % corners.length];
        a += p.x * q.z - q.x * p.z;
      }
      return Math.abs(a) / 2 * FT * FT;
    };

    const showCorners = () => {
      step = 'corners';
      msg.textContent = corners.length
        ? 'Tap the next floor corner. Go around the room in order. Tap the first corner again to close.'
        : 'Point the ring at a floor corner and tap the screen.';
      stat.textContent = corners.length >= 3 ? `${corners.length} corners · ${area().toFixed(0)} ft²` : `${corners.length} corners`;
      buttons([
        ['Undo', () => { if (!corners.length) return; corners.pop(); scene.remove(markers.pop()); drawOutline(); showCorners(); }],
        ['Close room', () => {
          if (corners.length < 3) return;
          if (crosses()) { msg.textContent = 'The outline crosses itself. Tap Undo until it looks right, then close.'; return; }
          closed = true; drawOutline(); showHeight();
        }, 'go'],
        ['Cancel', () => finish(null)]
      ]);
    };
    const showHeight = () => {
      step = 'height';
      msg.textContent = 'Ceiling height: tap where a wall meets the ceiling, or skip and type it in.';
      stat.textContent = `${area().toFixed(0)} ft²`;
      buttons([
        ['Skip', () => showWindows()],
        ['Back', () => { closed = false; drawOutline(); showCorners(); }]
      ]);
    };
    const showWindows = () => {
      step = 'windows';
      msg.textContent = pendingCorner
        ? 'Now tap the opposite corner of the same window.'
        : 'Windows: tap one corner of the frame, then the opposite corner. Or tap Done.';
      stat.textContent = `${area().toFixed(0)} ft²${height ? ` · ${ft(height)} ft ceiling` : ''} · ${windows.length} windows`;
      buttons([
        ['Undo window', () => {
          if (pendingCorner) { pendingCorner = null; scene.remove(pendingMarker); }
          else if (windows.length) { const w = windows.pop(); w.marks.forEach((m) => scene.remove(m)); }
          showWindows();
        }],
        ['Done', () => finish(result()), 'go']
      ]);
    };

    session.addEventListener('select', () => {
      if (!hasHit) { msg.textContent = 'No surface found there yet. Move the tablet a little and try again.'; return; }
      const p = hit.clone();
      if (step === 'corners') {
        if (floorY == null) floorY = p.y;
        p.y = floorY;                 // keep the outline flat on the floor
        if (corners.length >= 3 && Math.hypot(p.x - corners[0].x, p.z - corners[0].z) < 0.3) {
          // Back at the first corner: that closes the room.
          closed = true; drawOutline(); showHeight();
          msg.textContent = 'Room closed. ' + msg.textContent;
          return;
        }
        corners.push(p); markers.push(dot(p)); drawOutline(); showCorners();
      } else if (step === 'height') {
        height = Math.abs(p.y - floorY);
        dot(p, 0x22d3ee);
        showWindows();
      } else if (step === 'windows') {
        if (!pendingCorner) { pendingCorner = p; pendingMarker = dot(p, 0x22d3ee); }
        else {
          const m2 = dot(p, 0x22d3ee);
          windows.push({ a: pendingCorner, b: p, marks: [pendingMarker, m2] });
          pendingCorner = null; pendingMarker = null;
        }
        showWindows();
      }
    });

    renderer.setAnimationLoop((t, frame) => {
      if (!frame) return;
      const ref = renderer.xr.getReferenceSpace();
      const results = frame.getHitTestResults(hitSource);
      hasHit = false;
      if (results.length) {
        const pose = results[0].getPose(ref);
        if (pose) {
          reticle.visible = true;
          reticle.matrix.fromArray(pose.transform.matrix);
          hit.setFromMatrixPosition(reticle.matrix);
          hasHit = true;
          if (step === 'corners' && !corners.length && msg.textContent.startsWith('Move')) showCorners();
        }
      } else reticle.visible = false;
      renderer.render(scene, camera);
    });

    session.addEventListener('end', () => { cleanup(); if (!done) resolve(null); });

    let done = false;
    function result() {
      const pts = corners.map((c) => ({ x: c.x * FT, z: c.z * FT }));
      const wins = windows.map(({ a, b }) => {
        // Width runs along the wall (horizontal), height is vertical.
        const w = Math.hypot(a.x - b.x, a.z - b.z) * FT * 12;
        const h = Math.abs(a.y - b.y) * FT * 12;
        return { width_in: Math.round(w), height_in: Math.round(h),
                 mx: (a.x + b.x) / 2 * FT, mz: (a.z + b.z) / 2 * FT };
      });
      return { points: pts, height: height ? +(height * FT).toFixed(1) : null, windows: wins };
    }
    function finish(r) {
      done = true;
      resolve(r);
      session.end().catch(() => {});
    }
    function cleanup() {
      renderer.setAnimationLoop(null);
      renderer.domElement.remove();
      ui.hidden = true; ui.innerHTML = '';
    }

    showCorners();
    msg.textContent = 'Move the tablet slowly over the floor until the ring appears.';
  });
}
