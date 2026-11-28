/* Hermes 3D — robô compacto procedural (Three.js). Sem modelo externo, sem rede, sem chaves.
   API: HermesAvatar.create(container, {view:'bust'|'full'}) -> { setState, setLevel, wave, setView, dispose }
        HermesAvatar.attachToSite() liga o avatar ao #hermesVisor do EscalaMed (lê data-state e --mouth). */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  MeshBasicMaterial, SphereGeometry, CylinderGeometry, CapsuleGeometry, TorusGeometry, PlaneGeometry,
  ExtrudeGeometry, Shape, CanvasTexture, SRGBColorSpace, HemisphereLight, DirectionalLight,
  PMREMGenerator, ACESFilmicToneMapping, Vector3, MathUtils
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const CYAN = 0x5ef0ff;
const CYAN_CSS = '#6ff3ff';
const lerp = MathUtils.lerp;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

function webglOk() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

function roundedRect(w, h, r) {
  const s = new Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/* ── Rosto na tela (canvas 2D) ─────────────────────────────────────────── */
function createFace() {
  const W = 512, H = 352;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 2;
  let last = '';

  function pill(cx, cy, w, h) {
    const r = Math.min(h / 2, w / 2);
    g.beginPath();
    g.moveTo(cx - w / 2 + r, cy - h / 2);
    g.arcTo(cx + w / 2, cy - h / 2, cx + w / 2, cy + h / 2, r);
    g.arcTo(cx + w / 2, cy + h / 2, cx - w / 2, cy + h / 2, r);
    g.arcTo(cx - w / 2, cy + h / 2, cx - w / 2, cy - h / 2, r);
    g.arcTo(cx - w / 2, cy - h / 2, cx + w / 2, cy - h / 2, r);
    g.closePath();
  }

  function draw(f) {
    // Só redesenha quando algo visível mudou (economiza no celular).
    const key = [f.mode, f.lx.toFixed(2), f.ly.toFixed(2), f.blink.toFixed(2), f.mouth.toFixed(2),
      f.happy.toFixed(2), f.brow.toFixed(2), f.open.toFixed(2), f.mode === 'think' ? Math.floor(f.t * 6) : 0].join('|');
    if (key === last) return;
    last = key;
    g.clearRect(0, 0, W, H);
    g.save();
    g.strokeStyle = CYAN_CSS; g.fillStyle = CYAN_CSS;
    g.shadowColor = 'rgba(94,240,255,.95)'; g.shadowBlur = 22;
    g.lineCap = 'round'; g.lineJoin = 'round';

    const cx = W / 2, eyeY = H * 0.47, gap = W * 0.205;
    const ex = f.lx * 14, ey = f.ly * 7;           // o rosto inteiro acompanha o olhar um pouco
    // sobrancelhas
    g.lineWidth = 13;
    [-1, 1].forEach((side) => {
      const bx = cx + side * gap + ex * 0.6, by = H * 0.22 + ey * 0.5 - f.brow * 12 * (side === 1 && f.mode === 'think' ? 1.6 : 1);
      const tilt = f.mode === 'error' ? side * -0.22 : f.mode === 'think' ? (side === 1 ? 0.12 : -0.05) : 0;
      g.beginPath();
      g.ellipse(bx, by + 26, 56, 30, tilt, Math.PI * 1.18, Math.PI * 1.82);
      g.stroke();
    });
    // olhos
    const ew = W * 0.25, eh0 = H * 0.135 * f.open;
    [-1, 1].forEach((side) => {
      const x = cx + side * gap + ex, y = eyeY + ey;
      if (f.happy > 0.5 && f.blink < 0.5) {      // olhos "sorrindo" (^ ^)
        g.lineWidth = 14;
        g.beginPath(); g.ellipse(x, y + 16, ew * 0.38, 26, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
        return;
      }
      const eh = Math.max(7, eh0 * (1 - f.blink * 0.88));
      pill(x, y, ew, eh); g.fill();
      if (eh > 16) {
        g.save(); g.shadowBlur = 0; g.fillStyle = '#04141a';
        const pr = Math.min(eh * 0.36, 17);
        g.beginPath(); g.arc(x + f.lx * ew * 0.3, y + f.ly * eh * 0.22, pr, 0, Math.PI * 2); g.fill();
        g.restore();
      }
    });
    // nariz
    g.lineWidth = 10;
    g.beginPath(); g.moveTo(cx + ex * 0.8, H * 0.585 + ey); g.lineTo(cx + ex * 0.8, H * 0.645 + ey); g.stroke();
    // boca
    const mx = cx + ex * 0.8 + (f.mode === 'think' ? 26 : 0), my = H * 0.765 + ey;
    g.lineWidth = 11;
    if (f.mouth > 0.04) {                          // falando: boca aberta em "D"
      const mw = 62 + f.mouth * 10, mh = 8 + f.mouth * 46;
      g.beginPath();
      g.moveTo(mx - mw, my - 4);
      g.quadraticCurveTo(mx, my + 4, mx + mw, my - 4);
      g.quadraticCurveTo(mx + mw * 0.9, my + mh, mx, my + mh);
      g.quadraticCurveTo(mx - mw * 0.9, my + mh, mx - mw, my - 4);
      g.closePath();
      g.save(); g.globalAlpha = 0.3; g.fill(); g.restore();
      g.stroke();
    } else if (f.mode === 'error') {
      g.beginPath(); g.ellipse(mx, my + 34, 52, 26, 0, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    } else if (f.mode === 'think') {
      g.beginPath(); g.moveTo(mx - 34, my + 8); g.quadraticCurveTo(mx, my + 2, mx + 30, my - 4); g.stroke();
    } else {
      const sw = 64 + f.happy * 22, sd = 22 + f.happy * 16;
      g.beginPath(); g.moveTo(mx - sw, my - 6); g.quadraticCurveTo(mx, my + sd * 1.7, mx + sw, my - 6); g.stroke();
    }
    // pontinhos de "pensando"
    if (f.mode === 'think') {
      for (let i = 0; i < 3; i++) {
        const ph = (f.t * 2.4 - i * 0.45);
        const up = Math.max(0, Math.sin(ph * Math.PI)) * 10;
        const a = 0.35 + 0.65 * Math.max(0, Math.sin(ph * Math.PI));
        g.save(); g.globalAlpha = a;
        g.beginPath(); g.arc(W * 0.8 + i * 27, H * 0.095 - up * 0.8, 10, 0, Math.PI * 2); g.fill();
        g.restore();
      }
    }
    g.restore();
    // linhas de varredura bem leves (combina com o visor antigo)
    g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.22)';
    for (let y = 0; y < H; y += 5) g.fillRect(0, y, W, 2);
    g.restore();
    tex.needsUpdate = true;
  }
  return { tex, draw };
}

/* ── Corpo ─────────────────────────────────────────────────────────────── */
function buildRobot(face) {
  const white = new MeshPhysicalMaterial({ color: 0xf3f1ec, roughness: 0.3, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.18, sheen: 0.4, sheenColor: 0xdfe8ff });
  const black = new MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.38, metalness: 0.25 });
  const grey = new MeshStandardMaterial({ color: 0x8d9298, roughness: 0.35, metalness: 0.35 });
  const sole = new MeshStandardMaterial({ color: 0x33373d, roughness: 0.6, metalness: 0.1 });
  const glass = new MeshPhysicalMaterial({ color: 0x040a0e, roughness: 0.12, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 });
  const cyan = new MeshBasicMaterial({ color: CYAN, toneMapped: false });
  const faceMat = new MeshBasicMaterial({ map: face.tex, transparent: true, toneMapped: false, depthWrite: false });
  const M = (geo, mat, x = 0, y = 0, z = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); return m; };
  const rb = (w, h, d, r, seg = 4) => new RoundedBoxGeometry(w, h, d, seg, r);

  const root = new Group();
  const body = new Group(); root.add(body);          // sobe/desce com a respiração

  // Pernas e pés (fixos no chão)
  const legs = new Group(); root.add(legs);
  [-1, 1].forEach((s) => {
    const lx = s * 0.19, fz = s < 0 ? 0.06 : -0.02;
    legs.add(M(rb(0.34, 0.17, 0.5, 0.08), white, lx, 0.15, fz + 0.05));
    legs.add(M(rb(0.355, 0.06, 0.52, 0.028, 2), sole, lx, 0.045, fz + 0.05));
    legs.add(M(rb(0.17, 0.028, 0.03, 0.012, 2), cyan, lx, 0.07, fz + 0.315));
    const shin = M(new CylinderGeometry(0.112, 0.128, 0.19, 24), white, lx, 0.345, fz);
    legs.add(shin);
    legs.add(M(new CylinderGeometry(0.128, 0.128, 0.035, 24), black, lx, 0.24, fz));
    legs.add(M(new SphereGeometry(0.098, 20, 14), black, lx, 0.48, fz));
    legs.add(M(new CapsuleGeometry(0.1, 0.1, 6, 18), white, lx, 0.615, fz * 0.6));
    legs.add(M(new SphereGeometry(0.095, 20, 14), black, lx, 0.745, 0));
  });

  // Quadril e tronco
  body.add(M(rb(0.6, 0.16, 0.44, 0.07), white, 0, 0.8, 0));
  body.add(M(new CylinderGeometry(0.27, 0.29, 0.07, 32), black, 0, 0.9, 0));
  const torso = new Group(); torso.position.y = 1.2; body.add(torso);
  torso.add(M(rb(0.8, 0.6, 0.52, 0.19, 5), white));
  torso.add(M(rb(0.44, 0.3, 0.05, 0.05, 3), white, 0, -0.04, 0.25));   // painel do peito
  torso.add(M(rb(0.2, 0.042, 0.03, 0.016, 2), cyan, 0, 0.16, 0.268));
  [-1, 1].forEach((s) => {                                                 // painel lateral com luz
    torso.add(M(rb(0.04, 0.2, 0.1, 0.018, 2), black, s * 0.4, -0.02, 0.1));
    torso.add(M(rb(0.02, 0.15, 0.035, 0.008, 2), cyan, s * 0.418, -0.02, 0.1));
  });
  torso.add(M(new CylinderGeometry(0.13, 0.15, 0.16, 24), black, 0, 0.35, 0));   // pescoço

  // Braços: ombro -> cotovelo -> mão (articulados)
  function arm(s) {
    const shoulder = new Group(); shoulder.position.set(s * 0.47, 0.16, 0); torso.add(shoulder);
    shoulder.add(M(new SphereGeometry(0.105, 20, 14), black));
    shoulder.add(M(new CapsuleGeometry(0.085, 0.13, 6, 18), white, 0, -0.17, 0));
    shoulder.add(M(new CylinderGeometry(0.075, 0.075, 0.04, 18), black, 0, -0.27, 0));
    const elbow = new Group(); elbow.position.y = -0.31; shoulder.add(elbow);
    elbow.add(M(new SphereGeometry(0.072, 18, 12), black));
    elbow.add(M(new CapsuleGeometry(0.088, 0.11, 6, 18), white, 0, -0.14, 0));
    elbow.add(M(new CylinderGeometry(0.07, 0.07, 0.05, 18), black, 0, -0.245, 0));
    const hand = new Group(); hand.position.y = -0.31; elbow.add(hand);
    const palm = M(new SphereGeometry(0.075, 18, 12), black); palm.scale.set(1, 1.1, 0.8); hand.add(palm);
    for (let i = 0; i < 3; i++) {
      const f = M(new CapsuleGeometry(0.024, 0.05, 4, 8), black, (i - 1) * 0.045, -0.085, 0.03);
      f.rotation.x = 0.7; hand.add(f);
    }
    const th = M(new CapsuleGeometry(0.024, 0.045, 4, 8), black, -s * 0.07, -0.03, 0.04);
    th.rotation.z = s * 0.8; hand.add(th);
    return { shoulder, elbow, hand };
  }
  const armR = arm(-1);   // braço direito do robô (mão na cintura)
  const armL = arm(1);    // braço esquerdo (o que acena)

  // Cabeça
  const head = new Group(); head.position.set(0, 1.96, 0); body.add(head);
  head.add(M(rb(1.14, 0.88, 0.86, 0.22, 6), white));
  const scr = new ExtrudeGeometry(roundedRect(0.88, 0.6, 0.13), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 10 });
  head.add(M(scr, glass, 0, -0.005, 0.398));
  const facePlane = M(new PlaneGeometry(0.8, 0.55), faceMat, 0, -0.005, 0.4535);
  facePlane.renderOrder = 2; head.add(facePlane);
  const rings = [];
  [-1, 1].forEach((s) => {
    const ear = M(new CylinderGeometry(0.175, 0.175, 0.07, 36), grey, s * 0.585, -0.02, -0.02); ear.rotation.z = Math.PI / 2; head.add(ear);
    const cap = M(new CylinderGeometry(0.115, 0.125, 0.04, 32), grey, s * 0.63, -0.02, -0.02); cap.rotation.z = Math.PI / 2; head.add(cap);
    const ring = M(new TorusGeometry(0.142, 0.017, 8, 40), new MeshBasicMaterial({ color: CYAN, toneMapped: false, transparent: true }), s * 0.622, -0.02, -0.02);
    ring.rotation.y = Math.PI / 2; head.add(ring); rings.push(ring);
  });

  return { root, body, torso, head, armR, armL, rings, materials: [white, black, grey, sole, glass, cyan, faceMat] };
}

/* ── Avatar ────────────────────────────────────────────────────────────── */
function create(container, opts) {
  opts = opts || {};
  if (!webglOk()) return null;
  const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let renderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power', preserveDrawingBuffer: !!opts.preserve });
  } catch (e) { return null; }
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = SRGBColorSpace;
  const cv = renderer.domElement;
  cv.className = 'hermes-3d-canvas';
  cv.style.cssText = 'display:block;width:100%;height:100%;background:transparent;touch-action:manipulation';
  cv.setAttribute('aria-hidden', 'true');
  container.appendChild(cv);

  const scene = new Scene();
  const pm = new PMREMGenerator(renderer);
  const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env; pm.dispose();
  scene.add(new HemisphereLight(0xe8f4ff, 0x30405a, 0.9));
  const key = new DirectionalLight(0xffffff, 1.6); key.position.set(2.5, 4, 4); scene.add(key);
  const rim = new DirectionalLight(0x9eeaff, 1.1); rim.position.set(-3, 2.5, -2.5); scene.add(rim);

  const face = createFace();
  const R = buildRobot(face);
  scene.add(R.root);
  const camera = new PerspectiveCamera(26, 1, 0.1, 50);

  let view = opts.view || 'bust';
  let yaw = opts.yaw != null ? opts.yaw : 0.42;
  let state = 'idle', level = 0, lvl = 0;
  let waveT = opts.greet === false ? -1 : 0;   // aceno ao abrir
  const s = { lx: 0, ly: 0, blink: 0, brow: 0, open: 1, happy: 0, headX: 0, headY: 0, headZ: 0 };
  let nextBlink = 0.9, blinkT = -1, lookT = 0, lookX = 0, lookY = 0;
  let raf = 0, running = false, lastT = 0, t = 0, disposed = false, visible = true;

  function fit() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, opts.maxDpr || 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // enquadra: corpo inteiro (0..2.45) ou busto (tronco alto + cabeça)
    const tgt = view === 'full' ? { y: 1.22, hh: 1.5, hw: 1.05 } : { y: 1.84, hh: 0.74, hw: 0.95 };
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(tgt.hh / tan, tgt.hw / (tan * camera.aspect)) + 0.5;
    camera.position.set(0, tgt.y + (view === 'full' ? 0.25 : 0.12), d);
    camera.lookAt(0, tgt.y, 0);
    camera.updateProjectionMatrix();
  }
  fit();
  let ro = null;
  if (window.ResizeObserver) { ro = new ResizeObserver(fit); ro.observe(container); }
  else window.addEventListener('resize', fit);

  function frame(now) {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.05, lastT ? (now - lastT) / 1000 : 0.016);
    lastT = now; t += dt;
    step(dt);
    renderer.render(scene, camera);
    if (running) raf = requestAnimationFrame(frame);
  }

  function step(dt) {
    const m = reduce ? 0.25 : 1;
    // nível de áudio suavizado (sobe rápido, desce um pouco mais devagar)
    lvl = damp(lvl, state === 'speak' ? level : 0, level > lvl ? 30 : 14, dt);
    // piscar
    nextBlink -= dt;
    if (blinkT < 0 && nextBlink <= 0 && !reduce) { blinkT = 0; nextBlink = state === 'listen' ? 2.4 : 2 + Math.random() * 3.2; if (Math.random() < 0.18) nextBlink = 0.25; }
    if (blinkT >= 0) { blinkT += dt; s.blink = Math.sin(Math.min(1, blinkT / 0.16) * Math.PI); if (blinkT > 0.16) { blinkT = -1; s.blink = 0; } }
    // olhar
    lookT -= dt;
    if (lookT <= 0) { lookT = 1.2 + Math.random() * 2.4; lookX = (Math.random() * 2 - 1) * 0.6; lookY = (Math.random() * 2 - 1) * 0.3; }
    let tx = lookX * m, ty = lookY * m, brow = 0, open = 1, happy = 0;
    let hx = 0, hy = 0, hz = 0;
    if (state === 'think') { tx = 0.62 + Math.sin(t * 0.9) * 0.08; ty = -0.85; brow = 1; hz = -0.1; hx = -0.08; hy = 0.12; }
    else if (state === 'listen') { tx = Math.sin(t * 1.3) * 0.08; ty = 0; brow = 0.7; open = 1.22; hx = 0.05; hz = 0.06 * Math.sin(t * 0.8); }
    else if (state === 'speak') { tx = Math.sin(t * 1.9) * 0.18; ty = 0.05; brow = 0.25 + lvl * 0.5; hx = lvl * 0.08 + Math.sin(t * 5.3) * 0.015 * lvl; hy = Math.sin(t * 1.4) * 0.06; }
    else if (state === 'error') { tx = 0; ty = 0.4; brow = -0.2; hx = 0.12; }
    else { hy = Math.sin(t * 0.37) * 0.12 * m; hz = Math.sin(t * 0.29) * 0.03 * m; }
    // aceno / sorriso de boas-vindas
    let wave = 0;
    if (waveT >= 0) {
      waveT += dt;
      const dur = reduce ? 1.4 : 2.6;
      wave = waveT < 0.35 ? waveT / 0.35 : waveT > dur - 0.45 ? Math.max(0, (dur - waveT) / 0.45) : 1;
      happy = Math.max(happy, wave);
      if (state === 'idle') { tx = 0; ty = 0; hz = -0.08 * wave; hy = 0.08 * wave; }
      if (waveT > dur) waveT = -1;
    }
    s.lx = damp(s.lx, tx, 7, dt); s.ly = damp(s.ly, ty, 7, dt);
    s.brow = damp(s.brow, brow, 8, dt); s.open = damp(s.open, open, 10, dt); s.happy = damp(s.happy, happy, 9, dt);
    s.headX = damp(s.headX, hx, 5, dt); s.headY = damp(s.headY, hy, 4, dt); s.headZ = damp(s.headZ, hz, 4, dt);

    // corpo: respiração + balanço
    const br = Math.sin(t * 1.6) * m;
    R.body.position.y = br * 0.012;
    R.torso.scale.set(1 + br * 0.006, 1 + br * 0.01, 1 + br * 0.006);
    R.root.rotation.y = yaw + Math.sin(t * 0.45) * 0.05 * m + (state === 'listen' ? -0.12 : 0);
    R.body.rotation.z = Math.sin(t * 0.8) * 0.012 * m;
    R.head.rotation.set(s.headX + Math.sin(t * 1.6 + 0.6) * 0.01 * m, s.headY, s.headZ);
    // braço direito: mão na cintura
    R.armR.shoulder.rotation.set(0.12, 0, -0.62 + br * 0.01);
    R.armR.elbow.rotation.set(-0.25, 0, 1.75);
    R.armR.hand.rotation.set(0, 0, 0.3);
    // braço esquerdo: solto, ou acenando
    const wv = Math.sin(waveT * 9) * wave;
    R.armL.shoulder.rotation.set(lerp(-0.12, 0.3, wave), 0, lerp(0.16 + br * 0.01, 2.25, wave));
    R.armL.elbow.rotation.set(lerp(-0.35, 0, wave), 0, lerp(-0.08, 0.7 + wv * 0.4, wave));
    R.armL.hand.rotation.set(0, lerp(0, 0.4, wave), wv * 0.2 * wave);
    // anéis das orelhas pulsam com a voz / ao ouvir
    const glow = state === 'speak' ? 0.55 + lvl * 0.45 : state === 'listen' ? 0.7 + Math.sin(t * 5) * 0.3 : state === 'think' ? 0.6 + Math.sin(t * 3) * 0.25 : 0.85;
    R.rings.forEach((r) => { r.material.opacity = glow; });
    face.draw({ mode: state, lx: s.lx, ly: s.ly, blink: s.blink, mouth: state === 'speak' ? lvl : 0, happy: s.happy, brow: s.brow, open: s.open, t });
  }

  function start() { if (!running && !disposed) { running = true; lastT = 0; raf = requestAnimationFrame(frame); } }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  function onVis() { if (document.hidden) stop(); else if (visible) start(); }
  document.addEventListener('visibilitychange', onVis);
  start();

  return {
    canvas: cv,
    setState(next) { if (next && next !== state) { state = String(next); if (state === 'listen') { blinkT = 0; } } },
    setLevel(v) { level = Math.max(0, Math.min(1, Number(v) || 0)); },
    wave() { waveT = 0; },
    setView(v) { view = v === 'full' ? 'full' : 'bust'; fit(); },
    setYaw(v) { yaw = v; },
    setVisible(v) { visible = !!v; if (visible && !document.hidden) start(); else stop(); },
    get level() { return lvl; },
    get running() { return running; },
    renderNow(advance) { if (advance) step(advance); renderer.render(scene, camera); },
    get state() { return state; },
    dispose() {
      disposed = true; stop();
      document.removeEventListener('visibilitychange', onVis);
      if (ro) ro.disconnect();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      R.materials.forEach((mm) => mm.dispose()); R.rings.forEach((r) => r.material.dispose());
      face.tex.dispose(); env.dispose(); renderer.dispose();
      if (cv.parentNode) cv.parentNode.removeChild(cv);
    }
  };
}

/* ── Ligação com o Hermes do site ──────────────────────────────────────────
   Não mexe no hermes.js: lê o estado (data-state) e a abertura da boca (--mouth) que ele já publica
   no #hermesVisor — vale para a voz online (AnalyserNode), pré-respostas e voz do aparelho (ritmo).
   Desligar: localStorage.hermes3d = 'off'  ou  ?hermes3d=0 na URL. */
function disabledByUser() {
  try {
    if (/[?&]hermes3d=0\b/.test(location.search)) return true;
    return localStorage.getItem('hermes3d') === 'off';
  } catch (e) { return false; }
}

function attachToSite() {
  const visor = document.getElementById('hermesVisor');
  if (!visor || visor.querySelector('.hermes-3d') || disabledByUser()) return null;
  const shell = document.getElementById('shell');
  let av = null, host = null, raf = 0, checkT = 0, greeted = false;

  function mount() {
    if (av) return;
    host = document.createElement('div');
    host.className = 'hermes-3d';
    visor.appendChild(host);
    visor.classList.add('has-3d');      // o CSS esconde o rosto antigo e aumenta o visor
    av = create(host, { view: 'bust', greet: false, maxDpr: 2 });
    if (!av) { visor.classList.remove('has-3d'); host.remove(); host = null; return; }
    host.addEventListener('click', () => { if (av && av.state === 'idle') av.wave(); });
    loop();
  }
  function onScreen() {
    if (!shell || shell.classList.contains('hidden')) return false;
    const r = visor.getBoundingClientRect();
    return r.width > 0 && r.right > 0 && r.left < (window.innerWidth || 9999) && r.bottom > 0 && r.top < (window.innerHeight || 9999);
  }
  let wasVisible = null;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!av) return;
    av.setState(visor.dataset.state || 'idle');
    av.setLevel(parseFloat(visor.style.getPropertyValue('--mouth')) || 0);
    if (!now || now - checkT > 400) {        // visível? (no celular o menu fica fechado)
      checkT = now || 0;
      const v = onScreen();
      if (v !== wasVisible) {
        av.setVisible(v);
        if (v && !greeted) { greeted = true; av.wave(); }
        if (!v) greeted = shell && !shell.classList.contains('hidden') ? greeted : false;
        wasVisible = v;
      }
    }
  }
  mount();
  api.site = av;
  return av;
}

const api = { create, attachToSite, webglOk };
if (typeof window !== 'undefined') {
  window.HermesAvatar = api;
  if (!window.HERMES_AVATAR_MANUAL) {
    const go = () => attachToSite();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  }
}
export default api;
