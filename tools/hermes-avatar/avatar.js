/* Hermes 3D — robô compacto procedural (Three.js). Sem modelo externo, sem rede, sem chaves.
   API: HermesAvatar.create(container, {view:'bust'|'full'}) -> { setState, setLevel, wave, setView, dispose }
        HermesAvatar.attachToSite() liga o avatar ao #hermesVisor do EscalaMed (lê data-state e --mouth). */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  MeshBasicMaterial, SphereGeometry, CylinderGeometry, CapsuleGeometry, TorusGeometry, PlaneGeometry,
  ExtrudeGeometry, Shape, CanvasTexture, SRGBColorSpace, HemisphereLight, DirectionalLight,
  PMREMGenerator, ACESFilmicToneMapping, Vector3, MathUtils, AdditiveBlending, Path
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const CYAN = 0x4ff2dc;
const CYAN_CSS = '#63f5e0';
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
    g.shadowColor = 'rgba(70,245,220,.95)'; g.shadowBlur = 22;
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
    const ew = W * 0.255, eh0 = H * 0.15 * f.open;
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
        const pr = Math.min(eh * 0.38, 19);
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
function rrShape(w, h, r, hole) {
  const s = roundedRect(w, h, r);
  if (hole) s.holes.push(new Path(roundedRect(hole[0], hole[1], hole[2]).getPoints(12)));
  return s;
}

function buildRobot(face) {
  // branco perolado, quente, levemente acinzentado, brilho suave de verniz
  const white = new MeshPhysicalMaterial({ color: 0xddd8ce, roughness: 0.32, metalness: 0.0, clearcoat: 0.85, clearcoatRoughness: 0.2,
    sheen: 0.6, sheenRoughness: 0.5, sheenColor: 0xfff0dc, iridescence: 0.18, iridescenceIOR: 1.25, iridescenceThicknessRange: [120, 320] });
  const whiteSoft = white.clone(); whiteSoft.color.set(0xd9d4ca);
  const black = new MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.34, metalness: 0.3 });
  const grey = new MeshStandardMaterial({ color: 0x8a8f94, roughness: 0.38, metalness: 0.35 });
  const sole = new MeshStandardMaterial({ color: 0x2f3237, roughness: 0.62, metalness: 0.1 });
  const glass = new MeshPhysicalMaterial({ color: 0x03090c, roughness: 0.1, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 });
  const groove = new MeshStandardMaterial({ color: 0xb4afa5, roughness: 0.6, metalness: 0.0 });
  const cyan = new MeshBasicMaterial({ color: CYAN, toneMapped: false });
  const halo1 = new MeshBasicMaterial({ color: CYAN, toneMapped: false, transparent: true, opacity: 0.26, blending: AdditiveBlending, depthWrite: false });
  const halo2 = new MeshBasicMaterial({ color: CYAN, toneMapped: false, transparent: true, opacity: 0.1, blending: AdditiveBlending, depthWrite: false });
  const faceMat = new MeshBasicMaterial({ map: face.tex, transparent: true, toneMapped: false, depthWrite: false });
  const M = (geo, mat, x = 0, y = 0, z = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); return m; };
  const rb = (w, h, d, r, seg = 4) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
  // faixa de luz turquesa com glow
  const strip = (w, h, d, r) => {
    const g = new Group();
    g.add(M(rb(w, h, d, r, 2), cyan));
    const a = M(rb(w + 0.03, h + 0.03, d * 0.6, r + 0.012, 2), halo1); a.position.z = -0.004; g.add(a);
    const b = M(rb(w + 0.07, h + 0.07, d * 0.6, r + 0.03, 2), halo2); b.position.z = -0.008; g.add(b);
    return g;
  };
  const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };

  const root = new Group();
  const body = new Group(); root.add(body);

  // sombra suave no chão (transparente)
  const sc = document.createElement('canvas'); sc.width = sc.height = 128;
  const sg = sc.getContext('2d'); const gr = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
  const shTex = new CanvasTexture(sc);
  const shadow = new Mesh(new PlaneGeometry(1.5, 1.1), new MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.002, 0.05); root.add(shadow);

  // Pernas (fixas no chão): quadril, coxa, joelho, canela, tornozelo, pé
  const feet = [];
  [-1, 1].forEach((s) => {
    const lx = s * 0.175, fz = s < 0 ? 0.07 : -0.02;
    root.add(M(new SphereGeometry(0.09, 18, 14), black, lx, 0.72, 0));
    root.add(M(new CapsuleGeometry(0.112, 0.06, 6, 20), white, lx, 0.625, fz * 0.4));
    root.add(M(new CylinderGeometry(0.118, 0.118, 0.03, 24), black, lx, 0.53, fz * 0.7));
    root.add(M(new SphereGeometry(0.106, 20, 16), black, lx, 0.462, fz * 0.8));
    root.add(M(new CylinderGeometry(0.118, 0.118, 0.03, 24), black, lx, 0.395, fz * 0.9));
    root.add(M(new CylinderGeometry(0.116, 0.148, 0.17, 28), white, lx, 0.31, fz));
    root.add(M(new CylinderGeometry(0.15, 0.15, 0.034, 28), black, lx, 0.222, fz));
    const foot = new Group(); foot.position.set(lx, 0.2, fz); root.add(foot);
    foot.add(M(rb(0.41, 0.19, 0.58, 0.095, 5), white, 0, -0.09, 0.07));
    foot.add(M(rb(0.43, 0.05, 0.6, 0.024, 3), sole, 0, -0.178, 0.07));
    const fl = strip(0.2, 0.03, 0.03, 0.012); fl.position.set(0, -0.15, 0.372); foot.add(fl);
    foot.add(M(rb(0.15, 0.09, 0.05, 0.02, 2), black, 0, -0.07, -0.2));   // calcanhar
    feet.push(foot);
  });

  // Quadril e tronco
  body.add(M(rb(0.54, 0.17, 0.4, 0.07), whiteSoft, 0, 0.79, 0));
  body.add(M(new CylinderGeometry(0.24, 0.26, 0.05, 36), black, 0, 0.865, 0));
  const torso = new Group(); torso.position.y = 1.08; body.add(torso);
  torso.add(M(rb(0.72, 0.6, 0.5, 0.23, 6), white));
  // painel recortado no peito (moldura funda + painel levemente saliente)
  torso.add(M(new ExtrudeGeometry(rrShape(0.44, 0.32, 0.07, [0.41, 0.29, 0.06]), { depth: 0.012, bevelEnabled: false }), groove, 0, -0.06, 0.247));
  torso.add(M(rb(0.4, 0.28, 0.035, 0.055, 3), white, 0, -0.06, 0.252));
  const bar = strip(0.2, 0.04, 0.03, 0.016); bar.position.set(0, 0.2, 0.262); torso.add(bar);
  // painéis laterais com luz
  [-1, 1].forEach((s) => {
    torso.add(M(rb(0.06, 0.24, 0.14, 0.03, 3), black, s * 0.372, -0.09, 0.1));
    const sl = strip(0.022, 0.17, 0.04, 0.01); sl.position.set(s * 0.402, -0.09, 0.1); sl.rotation.y = s * Math.PI / 2 * 0; torso.add(sl);
  });
  torso.add(M(new CylinderGeometry(0.14, 0.16, 0.14, 28), black, 0, 0.36, 0));   // pescoço

  // Braços: ombro (anel preto + junta) -> braço -> cotovelo -> antebraço -> mão preta articulada
  function arm(s) {
    const shoulder = new Group(); shoulder.position.set(s * 0.44, 0.17, 0); torso.add(shoulder);
    const ringS = M(new CylinderGeometry(0.1, 0.1, 0.045, 24), black, -s * 0.05, 0, 0); ringS.rotation.z = Math.PI / 2; shoulder.add(ringS);
    shoulder.add(M(new SphereGeometry(0.088, 20, 16), black));
    shoulder.add(M(new CapsuleGeometry(0.096, 0.12, 8, 20), white, 0, -0.165, 0));
    shoulder.add(M(new CylinderGeometry(0.093, 0.093, 0.036, 24), black, 0, -0.265, 0));
    const elbow = new Group(); elbow.position.y = -0.32; shoulder.add(elbow);
    elbow.add(M(new SphereGeometry(0.075, 20, 16), black));
    elbow.add(M(new CapsuleGeometry(0.098, 0.09, 8, 20), white, 0, -0.145, 0));
    elbow.add(M(new CylinderGeometry(0.082, 0.082, 0.04, 24), black, 0, -0.245, 0));
    const hand = new Group(); hand.position.y = -0.3; hand.scale.setScalar(1.3); elbow.add(hand);
    hand.add(M(rb(0.115, 0.1, 0.085, 0.035, 3), black, 0, -0.045, 0));
    const fingers = [];
    for (let i = 0; i < 4; i++) {
      const g1 = new Group(); g1.position.set(s * 0 + (i - 1.5) * 0.027, -0.09, 0.008); hand.add(g1);
      g1.add(M(new CapsuleGeometry(0.0135, 0.032, 4, 8), black, 0, -0.024, 0));
      const g2 = new Group(); g2.position.y = -0.05; g1.add(g2);
      g2.add(M(new CapsuleGeometry(0.0125, 0.026, 4, 8), black, 0, -0.02, 0));
      fingers.push([g1, g2]);
    }
    const th = new Group(); th.position.set(-s * 0.06, -0.035, 0.03); th.rotation.z = s * 0.7; th.rotation.x = -0.5; hand.add(th);
    th.add(M(new CapsuleGeometry(0.0155, 0.035, 4, 8), black, 0, -0.03, 0));
    return { shoulder, elbow, hand, fingers, s };
  }
  const armR = arm(-1);   // braço direito do robô (mão na cintura)
  const armL = arm(1);    // braço esquerdo (acena)

  // Cabeça
  const head = new Group(); head.position.set(0, 1.93, 0); body.add(head);
  head.add(M(rb(1.3, 0.95, 0.9, 0.34, 8), white));
  // moldura (bezel) em volta da tela + vidro preto
  head.add(M(new ExtrudeGeometry(rrShape(0.92, 0.66, 0.16, [0.86, 0.6, 0.12]), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 3, curveSegments: 10 }), whiteSoft, 0, 0, 0.436));
  head.add(M(new ExtrudeGeometry(roundedRect(0.86, 0.6, 0.12), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 10 }), glass, 0, 0, 0.41));
  const facePlane = M(new PlaneGeometry(0.82, 0.56), faceMat, 0, 0, 0.4655);
  facePlane.renderOrder = 2; head.add(facePlane);
  const rings = [];
  [-1, 1].forEach((s) => {
    const ear = M(new CylinderGeometry(0.19, 0.19, 0.07, 40), grey, s * 0.665, -0.02, -0.02); ear.rotation.z = Math.PI / 2; head.add(ear);
    const cap = M(new CylinderGeometry(0.13, 0.14, 0.04, 36), grey, s * 0.7, -0.02, -0.02); cap.rotation.z = Math.PI / 2; head.add(cap);
    const rm = new MeshBasicMaterial({ color: CYAN, toneMapped: false, transparent: true });
    const ring = M(new TorusGeometry(0.155, 0.018, 10, 44, Math.PI * 1.55), rm, s * 0.7, -0.02, -0.02);
    ring.rotation.y = Math.PI / 2; ring.rotation.z = Math.PI * 0.72; head.add(ring); rings.push(ring);
  });

  return { root, body, torso, head, armR, armL, rings, feet, shadow, shTex };
}

/* ── Avatar ────────────────────────────────────────────────────────────── */
const SPIN_DUR = 1.4;
const SPIN_DUR_REDUCE = 1.6;
const smooth = (p) => p * p * (3 - 2 * p);
const rnd = (a, b) => a + Math.random() * (b - a);

function create(container, opts) {
  opts = opts || {};
  if (!webglOk()) return null;
  const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const calm = !!opts.calm;               // sem giros/gestos aleatórios (capturas de tela, testes)
  let renderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power', preserveDrawingBuffer: !!opts.preserve });
  } catch (e) { return null; }
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.outputColorSpace = SRGBColorSpace;
  const cv = renderer.domElement;
  cv.className = 'hermes-3d-canvas';
  cv.style.cssText = 'display:block;width:100%;height:100%;background:transparent;touch-action:manipulation';
  cv.setAttribute('aria-hidden', 'true');
  container.appendChild(cv);

  const scene = new Scene();
  const pm = new PMREMGenerator(renderer);
  const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env; scene.environmentIntensity = 0.85; pm.dispose();
  scene.add(new HemisphereLight(0xf2ecff, 0x2a3652, 0.7));
  const key = new DirectionalLight(0xfff4e6, 1.5); key.position.set(2.5, 4, 4); scene.add(key);
  const rim = new DirectionalLight(0x8ff5e6, 1.0); rim.position.set(-3, 2.5, -2.5); scene.add(rim);

  const face = createFace();
  const R = buildRobot(face);
  scene.add(R.root);
  const camera = new PerspectiveCamera(26, 1, 0.1, 50);

  let view = opts.view || 'full';
  let yaw = opts.yaw != null ? opts.yaw : 0.42;
  let state = 'idle', level = 0, lvl = 0;
  let waveT = opts.greet === false ? -1 : 0;   // aceno ao abrir
  const s = { lx: 0, ly: 0, blink: 0, brow: 0, open: 1, happy: 0, headX: 0, headY: 0, headZ: 0, curl: 0.95, lift: 0, sway: 0 };
  let nextBlink = 0.9, blinkT = -1, lookT = 0, lookX = 0, lookY = 0;
  const spin = { t: -1, a: 0, dir: 0, hold: false, dur: SPIN_DUR };
  let nextSpin = rnd(8, 12);          // primeiro giro cedo; os seguintes a cada 20–40 s
  const gest = { n: '', t: 0, d: 0 };
  let nextGest = rnd(4, 8);
  let raf = 0, running = false, lastT = 0, t = 0, disposed = false, visible = true;

  function fit() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, opts.maxDpr || 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // enquadra: corpo inteiro (0..2.5) ou busto
    const tgt = view === 'full' ? { y: 1.2, hh: 1.3, hw: 1.0 } : { y: 1.95, hh: 0.78, hw: 0.95 };
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(tgt.hh / tan, tgt.hw / (tan * camera.aspect)) + 0.25;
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

  // O girinho NÃO é bloqueado por prefers-reduced-motion (no Windows, "Efeitos de
  // animação" desligado ativa isso). Só fica um pouco mais suave. O botão da prévia
  // (force) gira mesmo no meio de um aceno ou gesto.
  function startSpin(force) {
    if (spin.t >= 0) return;
    if (!force && (calm || state !== 'idle' || waveT >= 0)) return;
    gest.n = ''; gest.t = 0;
    spin.t = 1e-4; spin.dir = 0; spin.hold = !!force;
    spin.dur = reduce ? SPIN_DUR_REDUCE : SPIN_DUR;
    nextSpin = rnd(20, 40);
  }
  const GESTS = { nod: 1.7, tilt: 2.6, shrug: 1.3, tap: 1.6, look: 2.8, arm: 2.2 };
  function startGesture(n) { gest.n = n; gest.t = 0; gest.d = GESTS[n]; }

  function step(dt) {
    const m = reduce ? 0.25 : 1;
    lvl = damp(lvl, state === 'speak' ? level : 0, level > lvl ? 30 : 14, dt);
    nextBlink -= dt;
    if (blinkT < 0 && nextBlink <= 0 && !reduce) { blinkT = 0; nextBlink = state === 'listen' ? 2.4 : 2 + Math.random() * 3.2; if (Math.random() < 0.18) nextBlink = 0.25; }
    if (blinkT >= 0) { blinkT += dt; s.blink = Math.sin(Math.min(1, blinkT / 0.16) * Math.PI); if (blinkT > 0.16) { blinkT = -1; s.blink = 0; } }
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

    // girinho (360°) de vez em quando — só dispara sozinho no ocioso. O timer
    // continua contando durante gestos (eles não adiam o giro para sempre).
    // Se o estado mudar no meio de um giro automático, termina/volta rápido.
    const dur = spin.dur || SPIN_DUR;
    if (spin.t < 0) {
      if (state === 'idle' && !calm) {
        nextSpin -= dt;
        if (nextSpin <= 0 && waveT < 0) startSpin(false);
      }
    } else {
      if (state !== 'idle' && !spin.hold && !spin.dir) spin.dir = spin.t / dur > 0.5 ? 2.4 : -2.4;
      spin.t += dt * (spin.dir || 1);
      if (spin.t >= dur || spin.t <= 0) { spin.t = -1; spin.a = 0; spin.dir = 0; spin.hold = false; }
      else spin.a = smooth(spin.t / dur) * Math.PI * 2;
    }
    const spinning = spin.t >= 0;
    const spinLean = spinning && !reduce ? Math.sin(Math.PI * Math.min(1, spin.t / dur)) : 0;

    // gestos sutis no ocioso
    let tapA = 0, shrug = 0, armG = 0;
    if (gest.n === '') {
      if (state === 'idle' && !spinning && waveT < 0 && !calm && !reduce) {
        nextGest -= dt;
        if (nextGest <= 0) { const names = Object.keys(GESTS); startGesture(names[Math.floor(Math.random() * names.length)]); nextGest = rnd(6, 12); }
      }
    } else {
      gest.t += dt * (state !== 'idle' ? 3 : 1);
      const p = gest.t / gest.d, e = Math.sin(Math.PI * Math.min(1, p));
      if (gest.t >= gest.d) { gest.n = ''; }
      else if (gest.n === 'nod') { hx += Math.max(0, Math.sin(p * Math.PI * 4)) * 0.2; brow += 0.2 * e; }
      else if (gest.n === 'tilt') { hz += 0.17 * e; hy += 0.12 * e; brow += 0.5 * e; }
      else if (gest.n === 'shrug') { shrug = e; hx -= 0.05 * e; happy = Math.max(happy, 0.6 * e); }
      else if (gest.n === 'tap') { tapA = Math.max(0, Math.sin(p * Math.PI * 6)) * 0.24; }
      else if (gest.n === 'look') { const q = Math.sin(p * Math.PI * 2); tx = q * 0.85; hy += q * 0.22; }
      else if (gest.n === 'arm') { armG = e; brow += 0.3 * e; hz += 0.05 * e; }
    }

    s.lx = damp(s.lx, tx, 7, dt); s.ly = damp(s.ly, ty, 7, dt);
    s.brow = damp(s.brow, brow, 8, dt); s.open = damp(s.open, open, 10, dt); s.happy = damp(s.happy, happy, 9, dt);
    s.headX = damp(s.headX, hx, 5, dt); s.headY = damp(s.headY, hy, 4, dt); s.headZ = damp(s.headZ, hz + spinLean * 0.05, 4, dt);
    s.lift = damp(s.lift, shrug, 10, dt);

    // corpo: respiração + balanço (e transferência de peso)
    const br = Math.sin(t * 1.6) * m;
    const shift = Math.sin(t * 0.21) * 0.012 * m;
    R.body.position.set(shift, br * 0.012 + spinLean * 0.015, 0);
    R.torso.scale.set(1 + br * 0.006, 1 + br * 0.01, 1 + br * 0.006);
    R.root.rotation.y = yaw + spin.a + Math.sin(t * 0.45) * 0.05 * m + (state === 'listen' ? -0.12 : 0);
    R.body.rotation.z = Math.sin(t * 0.8) * 0.012 * m + shift * 0.8;
    R.head.rotation.set(s.headX + Math.sin(t * 1.6 + 0.6) * 0.01 * m, s.headY, s.headZ);
    R.feet[1].rotation.x = -tapA;
    // braço direito: mão na cintura (ombros sobem no encolher)
    R.armR.shoulder.position.y = 0.17 + s.lift * 0.035;
    R.armL.shoulder.position.y = 0.17 + s.lift * 0.035;
    R.armR.shoulder.rotation.set(0.12, 0, -0.62 + br * 0.01);
    R.armR.elbow.rotation.set(-0.25, 0, 1.75);
    R.armR.hand.rotation.set(0, 0, 0.3);
    // braço esquerdo: solto, gesticulando ao falar, ou acenando
    const talk = state === 'speak' ? lvl : 0;
    const wv = Math.sin(waveT * 9) * wave;
    R.armL.shoulder.rotation.set(lerp(-0.12 - talk * 0.25 - armG * 0.2, 0.3, wave), 0, lerp(0.16 + br * 0.01 + talk * 0.2 + s.lift * 0.1 + armG * 0.22, 2.25, wave));
    R.armL.elbow.rotation.set(lerp(-0.35 - talk * 0.5 - armG * 0.9, 0, wave), 0, lerp(-0.08 + talk * 0.1, 0.7 + wv * 0.4, wave));
    R.armL.hand.rotation.set(0, lerp(0, 0.4, wave), wv * 0.2 * wave + Math.sin(t * 7) * talk * 0.15 + Math.sin(t * 8) * armG * 0.25);
    const curlL = lerp(0.95 - talk * 0.5 - armG * 0.6, 0.12, wave);
    R.armL.fingers.forEach((f, i) => { f[0].rotation.z = -R.armL.s * curlL * 1.15; f[1].rotation.z = -R.armL.s * curlL * 1.25; });
    R.armR.fingers.forEach((f) => { f[0].rotation.z = -R.armR.s * 1.1; f[1].rotation.z = -R.armR.s * 1.3; });
    // anéis das orelhas pulsam com a voz / ao ouvir
    const glow = state === 'speak' ? 0.6 + lvl * 0.4 : state === 'listen' ? 0.7 + Math.sin(t * 5) * 0.3 : state === 'think' ? 0.6 + Math.sin(t * 3) * 0.25 : 0.9;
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
    spin() { startSpin(true); },
    gesture(n) { if (GESTS[n]) startGesture(n); },
    setSpinTimer(sec) { nextSpin = sec; },
    get debug() { return { spinning: spin.t >= 0, spinAngle: spin.a, nextSpin: nextSpin, gesture: gest.n, reduced: reduce, spinDur: spin.dur || (reduce ? SPIN_DUR_REDUCE : SPIN_DUR) }; },
    setView(v) { view = v === 'bust' ? 'bust' : 'full'; fit(); },
    setYaw(v) { yaw = v; },
    setVisible(v) { visible = !!v; if (visible && !document.hidden) start(); else stop(); },
    renderNow(advance) { if (advance) step(advance); renderer.render(scene, camera); },
    get level() { return lvl; },
    get running() { return running; },
    get state() { return state; },
    dispose() {
      disposed = true; stop();
      document.removeEventListener('visibilitychange', onVis);
      if (ro) ro.disconnect();
      const done = new Set();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        [].concat(o.material || []).forEach((mm) => { if (!done.has(mm)) { done.add(mm); if (mm.map) mm.map.dispose(); mm.dispose(); } });
      });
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
    av = create(host, { view: 'full', greet: false, maxDpr: 2 });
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
