/* Hermes 3D — modelo GLB rigado (HermesBody) com tela NOVA no osso Head e rosto turquesa em canvas.
   Fallback procedural se o GLB não carregar. Sem rede além dos arquivos locais, sem chaves.
   API: HermesAvatar.create(container, {view:'bust'|'full'}) -> { setState, setLevel, setReading, wave, setView, dispose }
        HermesAvatar.attachToSite() liga o avatar ao #hermesVisor do EscalaMed (lê data-state, --mouth e data-lendo). */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  MeshBasicMaterial, DoubleSide, SphereGeometry, CylinderGeometry, CapsuleGeometry, TorusGeometry, PlaneGeometry,
  ExtrudeGeometry, Shape, ShapeGeometry, CanvasTexture, SRGBColorSpace, HemisphereLight, DirectionalLight,
  PMREMGenerator, ACESFilmicToneMapping, Vector3, Quaternion, Euler, Matrix4, Box3, MathUtils, AdditiveBlending, Path,
  AnimationMixer, LoopOnce, LoopRepeat, ClampToEdgeWrapping
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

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
function createFace(faceOpts) {
  const W = 512, H = 352;
  const bg = (faceOpts && Object.prototype.hasOwnProperty.call(faceOpts, 'bg')) ? faceOpts.bg : '#05070a';
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 2;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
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
      f.happy.toFixed(2), f.brow.toFixed(2), f.open.toFixed(2), (f.read || 0).toFixed(2),
      f.mode === 'think' ? Math.floor(f.t * 6) : 0].join('|');
    if (key === last) return;
    last = key;
    g.clearRect(0, 0, W, H);
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, W, H); }
    g.save();
    // margem interna: o rosto fica centralizado, sem cortar no quadro do visor
    g.translate(W * 0.06, H * 0.07);
    g.scale(0.88, 0.86);
    g.strokeStyle = CYAN_CSS; g.fillStyle = CYAN_CSS;
    g.shadowColor = 'rgba(70,245,220,.95)'; g.shadowBlur = 22;
    g.lineCap = 'round'; g.lineJoin = 'round';

    const cx = W / 2, eyeY = H * 0.47, gap = W * 0.205;
    const readingFace = (f.read || 0) > 0.35;
    const ex = f.lx * 14, ey = f.ly * 7 + (readingFace ? 14 : 0);          // lendo: o rosto desce bem em direção ao papel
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
      if (f.happy > 0.5 && f.blink < 0.5 && !readingFace) {
        g.lineWidth = 14;
        g.beginPath(); g.ellipse(x, y + 16, ew * 0.38, 26, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
        return;
      }
      if (readingFace) {
        // fenda baixa com pálpebra pesada em cima; pupila no bordo inferior, quase sem varredura
        const slitH = Math.max(11, eh0 * 0.38 * (1 - f.blink * 0.9));
        const eyeBottom = y + eh0 * 0.78;
        const slitY = eyeBottom - slitH / 2;
        pill(x, slitY, ew * 0.98, slitH); g.fill();
        if (slitH > 7 && f.blink < 0.85) {
          g.save(); g.shadowBlur = 0; g.fillStyle = '#04141a';
          const pr = Math.min(slitH * 0.62, 15);
          const px = x + (f.lx || 0) * ew * 0.06;
          const py = slitY + slitH * 0.48; // pupila colada no bordo de baixo
          g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.fill();
          g.restore();
        }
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
    } else if ((f.read || 0) > 0.35) {
      /* boca neutra, quase reta — lendo com atenção, sem sorriso presunçoso */
      g.beginPath(); g.moveTo(mx - 40, my + 8); g.lineTo(mx + 40, my + 8); g.stroke();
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
    // linhas de varredura leves, SEM furar o alpha (senão o rosto assado aparece por baixo)
    g.save();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(0,0,0,.20)';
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

function buildPaper() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 320;
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 2;
  function draw(n) {
    const g = cv.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 320);
    grd.addColorStop(0, '#ffe66f'); grd.addColorStop(1, '#f4cc3f');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 320);
    g.fillStyle = 'rgba(255,248,210,.95)';
    g.fillRect(88, 2, 80, 26);
    g.strokeStyle = '#5a4314'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
    const lines = [
      [28, 86,  70, 78, 140, 90,  228, 84],
      [28, 130, 80, 138, 150, 124, 228, 132],
      [28, 174, 60, 166, 148, 180, 228, 170],
      [28, 218, 90, 224, 160, 214, 200, 220],
      [28, 262, 70, 256, 120, 266, 150, 260]
    ];
    lines.forEach((p) => {
      g.beginPath(); g.moveTo(p[0], p[1]);
      g.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]); g.stroke();
    });
    if (n > 0) {
      g.fillStyle = '#5a4314';
      g.font = 'bold 36px ui-sans-serif,system-ui,sans-serif';
      g.textAlign = 'right'; g.textBaseline = 'top';
      g.fillText(n > 9 ? '9+' : String(n), 236, 36);
    }
    tex.needsUpdate = true;
  }
  draw(0);
  // folha levemente curvada (os lados recuam um pouco), para não parecer uma placa rígida
  const group = new Group();
  const W = 0.58, H = 0.48, thick = 0.012, segs = 5, bend = 0.14;
  const stripW = W / segs;
  const mat = new MeshStandardMaterial({ color: 0xe8c44a, roughness: 0.78, metalness: 0 });
  const frontMat = new MeshBasicMaterial({ map: tex, toneMapped: false });
  const rad = bend < 1e-4 ? 1e6 : (W * 0.5) / Math.sin(bend);
  for (let i = 0; i < segs; i++) {
    const u0 = i / segs, u1 = (i + 1) / segs;
    const mid = (u0 + u1) * 0.5 - 0.5;
    const ang = mid * 2 * bend;
    const g = new Group();
    g.position.set(Math.sin(ang) * rad, 0, (Math.cos(ang) - 1) * rad);
    g.rotation.y = ang;
    const sheet = new Mesh(new RoundedBoxGeometry(stripW + 0.006, H, thick, 1, 0.008), mat);
    const geo = new PlaneGeometry(stripW + 0.003, H * 0.96);
    const uv = geo.attributes.uv;
    for (let v = 0; v < uv.count; v++) uv.setX(v, u0 + uv.getX(v) * (u1 - u0));
    const front = new Mesh(geo, frontMat);
    front.position.z = thick * 0.5 + 0.0016;
    g.add(sheet); g.add(front);
    group.add(g);
  }
  group.visible = false;
  group.scale.setScalar(0.001);
  return { group, tex, draw, count: 0, width: W, height: H };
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
  // Hierarquia articulada: body (posição + giro) > hip (quadril, pivô y=.8) > spine (tronco, pivô y=.9) > up (coordenadas absolutas)
  const body = new Group(); root.add(body);
  const hip = new Group(); hip.position.y = 0.8; body.add(hip);
  const pelvisUp = new Group(); pelvisUp.position.y = -0.8; hip.add(pelvisUp);
  const spine = new Group(); spine.position.y = 0.1; hip.add(spine);
  const up = new Group(); up.position.y = -0.9; spine.add(up);

  // sombra suave no chão (transparente)
  const sc = document.createElement('canvas'); sc.width = sc.height = 128;
  const sg = sc.getContext('2d'); const gr = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
  const shTex = new CanvasTexture(sc);
  const shadow = new Mesh(new PlaneGeometry(1.5, 1.1), new MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.002, 0.05); root.add(shadow);

  const feet = [];
  // Pernas articuladas (quadril > joelho > tornozelo), resolvidas por IK no create(): os pés ficam plantados onde a dança mandar
  const legs = [];
  [-1, 1].forEach((s) => {
    const lx = s * 0.175;
    const leg = new Group(); leg.position.set(lx, 0.72, 0); body.add(leg);
    leg.add(M(new SphereGeometry(0.09, 18, 14), black, 0, 0, 0));                         // junta do quadril
    leg.add(M(new CapsuleGeometry(0.112, 0.06, 6, 20), white, 0, -0.095, 0));             // coxa
    leg.add(M(new CylinderGeometry(0.118, 0.118, 0.03, 24), black, 0, -0.19, 0));
    const knee = new Group(); knee.position.set(0, -0.258, 0); leg.add(knee);            // joelho
    knee.add(M(new SphereGeometry(0.106, 20, 16), black, 0, 0, 0));
    knee.add(M(new CylinderGeometry(0.118, 0.118, 0.03, 24), black, 0, -0.067, 0));
    knee.add(M(new CylinderGeometry(0.116, 0.148, 0.17, 28), white, 0, -0.152, 0));       // canela
    knee.add(M(new CylinderGeometry(0.15, 0.15, 0.034, 28), black, 0, -0.24, 0));         // anel do tornozelo
    const foot = new Group(); foot.position.set(0, -0.262, 0); knee.add(foot);           // tornozelo / pé
    foot.add(M(rb(0.41, 0.19, 0.58, 0.095, 5), white, 0, -0.09, 0.07));
    foot.add(M(rb(0.43, 0.05, 0.6, 0.024, 3), sole, 0, -0.178, 0.07));
    const fl = strip(0.2, 0.03, 0.03, 0.012); fl.position.set(0, -0.15, 0.372); foot.add(fl);
    foot.add(M(rb(0.15, 0.09, 0.05, 0.02, 2), black, 0, -0.07, -0.2));   // calcanhar
    feet.push(foot);
    legs.push({ leg, knee, foot, s });
  });

  // Quadril e tronco
  pelvisUp.add(M(rb(0.54, 0.17, 0.4, 0.07), whiteSoft, 0, 0.79, 0));
  pelvisUp.add(M(new CylinderGeometry(0.24, 0.26, 0.05, 36), black, 0, 0.865, 0));
  const torso = new Group(); torso.position.y = 1.08; up.add(torso);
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
    const thumb = new Group(); thumb.position.set(-s * 0.06, -0.035, 0.03); thumb.rotation.z = s * 0.7; thumb.rotation.x = -0.5; hand.add(thumb);
    thumb.add(M(new CapsuleGeometry(0.0155, 0.035, 4, 8), black, 0, -0.03, 0));
    return { shoulder, elbow, hand, fingers, thumb, s };
  }
  const armR = arm(-1);   // braço direito do robô (mão na cintura)
  const armL = arm(1);    // braço esquerdo (acena)

  // Cabeça
  const head = new Group(); head.position.set(0, 1.93, 0); up.add(head);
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

  const paper = buildPaper();
  paper.group.position.set(0, 0.28, 0.62);
  paper.group.rotation.set(-0.78, 0, -0.06);
  torso.add(paper.group);

  return { root, body, hip, spine, up, torso, head, armR, armL, rings, feet, legs, shadow, shTex, paper };
}

/* ── Avatar ────────────────────────────────────────────────────────────── */
/* ── Passinho de dança (articulado) ───────────────────────────────────────────
   Cada variação é uma função do tempo normalizado p∈[0,1] que devolve a pose do corpo:
   giro do corpo (psi), deslocamento/agachar (bx,by,bz), quadril (h*), tronco (s*), cabeça (hd*),
   braços (aL/aR) e pés no CHÃO (feet, em coordenadas do mundo — as pernas fazem IK até eles).
   O corpo gira em etapas: o quadril puxa, o tronco e a cabeça ficam um pouco atrás. */
const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const clampN = (x, a, b) => Math.max(a, Math.min(b, x));
const sst = (a, b, x) => { const u = clamp01((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const e3 = (x) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const bell = (a, b, x) => Math.sin(Math.PI * clamp01((x - a) / (b - a)));
const L1 = 0.258, L2 = 0.262, HIP_Y = 0.72, ANKLE_Y = 0.2, HIP_X = 0.175;
const REST_FEET = [{ x: -0.175, z: 0.07 }, { x: 0.175, z: -0.02 }];
const DANCES = {
  giro: { dur: 2.0, nome: 'giro de braços abertos' },
  step: { dur: 2.1, nome: 'step-touch com balanço de ombros e giro' },
  meia: { dur: 2.1, nome: 'meia-volta com olhada e pose final' }
};
const DANCE_KEYS = Object.keys(DANCES);
const toeLift = (h) => h >= 0 ? 0.36 * Math.sin(h) + 0.2 * (1 - Math.cos(h)) : 0.2 * (Math.sin(-h) + Math.cos(h) - 1);
const world = (ox, oz, psi, bx, bz) => ({ x: bx + ox * Math.cos(psi) + oz * Math.sin(psi), z: bz - ox * Math.sin(psi) + oz * Math.cos(psi) });
const arm0 = () => ({ w: 0, sx: 0, out: 0, bend: 0, ex: 0, curl: 0.3 });

function danceFrame(kind, p, k) {
  const F = { psi: 0, bx: 0, by: 0, bz: 0, hx: 0, hy: 0, hz: 0, sx: 0, sy: 0, sz: 0, hdx: 0, hdy: 0, hdz: 0, happy: 0, brow: 0, aL: arm0(), aR: arm0(), feet: [] };
  const wAll = sst(0, 0.07, p) * (1 - sst(0.9, 1, p));
  const footPair = (ox0, oz0, ox1, oz1, h, psi, bx, bz) => {
    const lift = toeLift(h);
    const a = world(-ox0, oz0, psi, bx, bz), b = world(ox1, oz1, psi, bx, bz);
    F.feet = [{ x: a.x, z: a.z, lift, yaw: 0, heel: h }, { x: b.x, z: b.z, lift, yaw: 0, heel: h }];
    return lift;
  };
  const setArms = (wl, wr, L, R) => { Object.assign(F.aL, L, { w: wl }); Object.assign(F.aR, R, { w: wr }); };

  if (kind === 'giro') {
    // 1) prepara (joelhos dobram, braços para trás, tronco contra-gira) 2) quadril puxa o giro, braços abertos 3) pousa com bounce
    const seg = (q) => TAU * e3(clamp01((q - 0.22) / 0.56));
    const psi = seg(p), lead = clampN(seg(p + 0.035) - psi, -0.55, 0.55);
    const prep = sst(0, 0.2, p) * (1 - sst(0.2, 0.32, p)), land = bell(0.8, 0.95, p);
    const stance = sst(0.12, 0.28, p) * (1 - sst(0.8, 0.9, p));
    const h = 0.34 * k * bell(0.2, 0.8, p);
    const u = clamp01((p - 0.22) / 0.56);
    F.psi = psi;
    F.hy = lead * 1.0; F.sy = -lead * 1.5 - 0.4 * prep * k; F.hdy = -lead * 0.55;
    F.hz = 0.06 * k * Math.sin(TAU * 1.5 * u) * sst(0.22, 0.3, p) * (1 - sst(0.75, 0.8, p));
    F.sz = -F.hz * 0.8;
    F.hdx = -0.12 * sst(0.8, 0.9, p) * (1 - sst(0.95, 1, p)); F.hdz = 0.1 * k * Math.sin(TAU * 1.5 * u + 1) * bell(0.22, 0.78, p);
    const lift = footPair(lerpN(HIP_X, 0.09, stance), lerpN(0.07, 0.04, stance), lerpN(HIP_X, 0.09, stance), lerpN(-0.02, -0.03, stance), h, psi, 0, 0);
    F.by = -0.10 * k * prep + lift * 0.85 - 0.07 * k * land;
    const open = sst(0.16, 0.32, p) * (1 - sst(0.82, 0.96, p)), pre = 1 - sst(0.14, 0.3, p);
    const out = lerpN(0.4, 1.45, sst(0.16, 0.34, p)) + 0.2 * k * Math.sin(TAU * 1.5 * u) * open - 0.35 * sst(0.84, 0.95, p);
    const A = { sx: lerpN(0.6, -0.05, 1 - pre), out, bend: 0.12 + 0.1 * Math.sin(TAU * 1.5 * u + 1) * open, ex: -0.1, curl: 0.2 };
    setArms(wAll, wAll, A, A);
    F.happy = 0.85 * sst(0.8, 0.88, p) * (1 - sst(0.96, 1, p)); F.brow = 0.3 * open;
  } else if (kind === 'step') {
    // balanço lateral com step-touch (peso passa de um pé para o outro, pé livre toca ao lado), ombros balançam, depois giro rápido e pose
    const wide = sst(0, 0.1, p) * (1 - sst(0.5, 0.62, p));
    const sway = (p > 0.1 && p < 0.58) ? Math.sin(TAU * (p - 0.1) / 0.48) : 0;
    const beat = Math.sin(TAU * (p - 0.1) / 0.24) * (p > 0.1 && p < 0.58 ? 1 : 0);
    const seg = (q) => TAU * e3(clamp01((q - 0.6) / 0.3));
    const psi = seg(p), lead = clampN(seg(p + 0.035) - psi, -0.55, 0.55);
    const gather = sst(0.5, 0.62, p) * (1 - sst(0.9, 1, p));
    const tx0 = lerpN(HIP_X, 0.27, wide);
    F.psi = psi;
    F.bx = 0.1 * k * sway;
    F.sz = 0.1 * k * sway; F.hz = -0.07 * k * sway; F.hdz = -0.09 * k * sway;
    F.hy = lead; F.sy = -lead * 1.5; F.hdy = -lead * 0.55;
    // pés: pé livre sai e volta tocando ao lado do pé de apoio
    const t1 = sst(0.12, 0.22, p) * (1 - sst(0.24, 0.34, p)), t2 = sst(0.36, 0.46, p) * (1 - sst(0.48, 0.58, p));
    const gx = gather;
    const fx0 = lerpN(-tx0 + 0.13 * t1, -0.09, gx), fx1 = lerpN(tx0 - 0.13 * t2, 0.09, gx);
    const h = 0.34 * k * bell(0.62, 0.9, p);
    const tl = toeLift(h);
    const hh0 = h + 0.3 * k * bell(0.14, 0.32, p), hh1 = h + 0.3 * k * bell(0.38, 0.56, p);
    const lift0 = 0.03 * k * bell(0.12, 0.34, p) + toeLift(hh0), lift1 = 0.03 * k * bell(0.36, 0.58, p) + toeLift(hh1);
    const a = world(fx0, lerpN(0.07, 0.04, gx), psi, 0, 0), b = world(fx1, lerpN(-0.02, -0.03, gx), psi, 0, 0);
    // quando o corpo se desloca de lado, os pés ficam no chão (coordenadas do mundo, já que psi=0 fora do giro)
    F.feet = [{ x: a.x, z: a.z, lift: lift0, yaw: 0, heel: hh0 }, { x: b.x, z: b.z, lift: lift1, yaw: 0, heel: hh1 }];
    const land = bell(0.9, 1, p);
    F.by = -0.05 * k * bell(0, 0.1, p) - 0.025 * k * Math.abs(beat) * 0.6 + tl * 0.85 - 0.06 * k * land - 0.02 * k * Math.abs(Math.sin(TAU * (p - 0.1) / 0.24)) * (p > 0.1 && p < 0.58 ? 1 : 0);
    // braços: "empurrando" no ritmo, depois abertos no giro e em V na pose
    const pump = Math.sin(TAU * (p - 0.1) / 0.24);
    const swingW = sst(0.04, 0.14, p) * (1 - sst(0.54, 0.62, p));
    const spinW = sst(0.58, 0.64, p) * (1 - sst(0.88, 0.93, p));
    const poseW = sst(0.9, 0.93, p) * (1 - sst(0.985, 1, p));
    const wA = Math.max(swingW, spinW, poseW);
    const A = { sx: 0.3 * pump * k * swingW * (1 - spinW), out: lerpN(0.78, 1.2, spinW) + 1.0 * poseW + 0.12 * k * pump * swingW, bend: lerpN(1.1, 0.25, spinW) - 0.1 * poseW, ex: lerpN(-0.55, -0.1, spinW), curl: lerpN(0.7, 0.2, spinW) };
    const B = Object.assign({}, A, { sx: -A.sx });
    setArms(wA, wA, A, B);
    F.happy = 0.9 * sst(0.9, 0.94, p) * (1 - sst(0.985, 1, p)); F.brow = 0.25 * swingW + 0.3 * spinW;
  } else {
    // meia-volta: quadril puxa, olha por cima do ombro com bounce nos quadris, completa a volta e fecha numa pose
    const h1 = 0.7 * Math.PI;
    let psi;
    if (p < 0.36) psi = h1 * e3((p - 0.12) / 0.24);
    else if (p < 0.5) psi = h1 + 0.03 * Math.PI * sst(0.36, 0.5, p);
    else psi = h1 + 0.03 * Math.PI + (TAU - h1 - 0.03 * Math.PI) * e3((p - 0.5) / 0.24);
    const psiAt = (q) => { if (q < 0.12) return 0; if (q < 0.36) return h1 * e3((q - 0.12) / 0.24); if (q < 0.5) return h1 + 0.03 * Math.PI * sst(0.36, 0.5, q); if (q < 0.74) return h1 + 0.03 * Math.PI + (TAU - h1 - 0.03 * Math.PI) * e3((q - 0.5) / 0.24); return TAU; };
    const lead = clampN(psiAt(p + 0.035) - psi, -0.55, 0.55);
    const prep = sst(0, 0.12, p) * (1 - sst(0.12, 0.2, p));
    const look = sst(0.3, 0.4, p) * (1 - sst(0.5, 0.58, p));
    const wig = Math.sin(TAU * 2 * (p - 0.36) / 0.14) * look;
    const pose = sst(0.74, 0.8, p) * (1 - sst(0.92, 1, p));
    const land = bell(0.74, 0.82, p);
    const stance = sst(0.08, 0.2, p) * (1 - sst(0.72, 0.8, p));
    const h = 0.3 * k * (bell(0.14, 0.72, p));
    F.psi = psi;
    F.hy = lead; F.sy = -lead * 1.5 - 1.0 * look - 0.25 * prep * k; F.hdy = -lead * 0.55 - 0.8 * look + 0.2 * pose;
    F.hz = 0.1 * k * wig - 0.07 * k * pose; F.sz = -0.05 * wig; F.hdz = 0.16 * k * pose;
    F.hdx = -0.1 * pose;
    // pés: juntos para girar; na pose o pé direito vai à frente com calcanhar no chão
    const lift = toeLift(h);
    const pop = pose;
    const a = world(-lerpN(HIP_X, 0.1, stance), lerpN(0.07, 0.04, stance), psi, 0, 0), b = world(lerpN(HIP_X, 0.1, stance) + 0.04 * pop, lerpN(-0.02, -0.03, stance) + 0.15 * pop, psi, 0, 0);
    const hb = h - 0.3 * pop;
    F.feet = [{ x: a.x, z: a.z, lift, yaw: 0, heel: h }, { x: b.x, z: b.z, lift: toeLift(hb), yaw: 0.35 * pop, heel: hb }];
    F.by = -0.06 * k * prep + lift * 0.85 - 0.03 * k * look * (1 - Math.cos(TAU * 2 * (p - 0.36) / 0.14)) * 0.5 - 0.07 * k * land;
    const hands = look;                                      // mãos na cintura enquanto olha para trás
    const A0 = { sx: 0.12, out: 0.62, bend: 1.75, ex: -0.25, curl: 1.0 };
    const spinW = sst(0.12, 0.2, p) * (1 - sst(0.3, 0.38, p)) + sst(0.5, 0.56, p) * (1 - sst(0.72, 0.78, p));
    const open = { sx: 0, out: 1.1, bend: 0.2, ex: -0.1, curl: 0.25 };
    const wA = Math.max(hands, spinW, pose);
    const mix = (A, B, t) => ({ sx: lerpN(A.sx, B.sx, t), out: lerpN(A.out, B.out, t), bend: lerpN(A.bend, B.bend, t), ex: lerpN(A.ex, B.ex, t), curl: lerpN(A.curl, B.curl, t) });
    const baseSpin = mix(A0, open, clamp01(spinW * 1.2));
    const vArm = { sx: -0.1, out: 2.4, bend: 0.2, ex: -0.1, curl: 0.2 };                 // braço esquerdo em V na pose
    const aLpose = mix(baseSpin, vArm, pose);
    const aRpose = mix(baseSpin, { sx: 0.12, out: 0.62, bend: 1.75, ex: -0.25, curl: 1.0 }, Math.max(pose, hands));
    setArms(wA, wA, aLpose, aRpose);
    F.happy = 0.95 * pose; F.brow = 0.35 * pose + 0.25 * look;
  }
  // fora do giro, tudo que é "pose" respeita a rampa de entrada/saída
  F.by *= 1; F.hdy *= 1;
  F.wAll = wAll;
  return F;
}
function lerpN(a, b, t) { return a + (b - a) * t; }
const rnd = (a, b) => a + Math.random() * (b - a);

/* IK de perna em 2 ossos: leva o tornozelo até T (coordenadas do corpo, relativas ao quadril); joelho dobra para a frente. */
const _dir = new Vector3(), _ax = new Vector3(), _th = new Vector3(), _sh = new Vector3(), _T = new Vector3(), _hp = new Vector3();
const _pL = new Vector3(), _pR = new Vector3(), _pE = new Vector3(), _pM = new Vector3();
const _xA = new Vector3(), _yA = new Vector3(), _zA = new Vector3(), _upA = new Vector3(), _fwdA = new Vector3();
const _m4 = new Matrix4();
const _qh = new Quaternion(), _qs = new Quaternion(), _qd = new Quaternion(), _qt = new Quaternion(), _qP = new Quaternion();
const V_DOWN = new Vector3(0, -1, 0), V_FWD = new Vector3(0, 0, 1), V_X = new Vector3(1, 0, 0), V_Y = new Vector3(0, 1, 0);
function solveLeg(Lg, T, yaw, heel, tap) {
  let D = T.length();
  const maxD = L1 + L2 - 0.0015;
  if (D > maxD) { T.multiplyScalar(maxD / D); D = maxD; }
  if (D < 0.2) { T.multiplyScalar(0.2 / Math.max(D, 1e-4)); D = 0.2; }
  _dir.copy(T).divideScalar(D);
  const alpha = Math.acos(clampN((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
  _ax.crossVectors(_dir, V_FWD);
  if (_ax.lengthSq() < 1e-6) _ax.set(-1, 0, 0);
  _ax.normalize();
  _th.copy(_dir).applyAxisAngle(_ax, alpha);
  _qh.setFromUnitVectors(V_DOWN, _th);
  _sh.copy(T).addScaledVector(_th, -L1).normalize();
  _qs.setFromUnitVectors(V_DOWN, _sh);
  Lg.leg.quaternion.copy(_qh);
  Lg.knee.quaternion.copy(_qh).invert().multiply(_qs);
  _qd.setFromAxisAngle(V_Y, yaw); _qt.setFromAxisAngle(V_X, heel); _qd.multiply(_qt);
  Lg.foot.quaternion.copy(_qs).invert().multiply(_qd);
  if (tap) { _qt.setFromAxisAngle(V_X, -tap); Lg.foot.quaternion.multiply(_qt); }
}


function defaultAssetBase() {
  try {
    const scripts = document.getElementsByTagName('script');
    for (let i = scripts.length - 1; i >= 0; i--) {
      const src = scripts[i].getAttribute('src') || '';
      if (src.indexOf('hermes-avatar.js') !== -1) {
        const abs = new URL(src, document.baseURI);
        return abs.href.replace(/[^/]+$/, '') + 'tools/hermes-avatar/';
      }
    }
  } catch (e) { /* ignore */ }
  try { return new URL('tools/hermes-avatar/', document.baseURI).href; } catch (e2) { return 'tools/hermes-avatar/'; }
}

let _dracoLoader = null;
function getDracoLoader(decoderPath) {
  if (!_dracoLoader) {
    _dracoLoader = new DRACOLoader();
    _dracoLoader.setDecoderPath(decoderPath);
    _dracoLoader.preload();
  }
  return _dracoLoader;
}

function findGlbVisorParts(root) {
  let head = null, body = null, oldScreen = null;
  root.traverse((o) => {
    if (o.isBone && o.name === 'Head') head = o;
    if (!o.isMesh) return;
    if (o.name === 'HermesBody') body = o;
    const ex = o.userData || {};
    if (o.name === 'FaceScreen' || ex.isFaceScreen || (o.material && o.material.name === 'FaceScreen')) oldScreen = o;
  });
  return { head, body, oldScreen };
}

function visorFrameInHead(oldScreen, head) {
  oldScreen.updateMatrixWorld(true);
  head.updateMatrixWorld(true);
  const pos = oldScreen.geometry.attributes.position;
  const nrm = oldScreen.geometry.attributes.normal;
  const headInv = new Matrix4().copy(head.matrixWorld).invert();
  const box = new Box3();
  const v = new Vector3();
  const n = new Vector3();
  const accN = new Vector3();
  const count = pos.count;
  const step = Math.max(1, Math.floor(count / 1500));
  for (let i = 0; i < count; i += step) {
    v.fromBufferAttribute(pos, i);
    if (typeof oldScreen.applyBoneTransform === 'function') oldScreen.applyBoneTransform(i, v);
    v.applyMatrix4(oldScreen.matrixWorld);
    v.applyMatrix4(headInv);
    box.expandByPoint(v);
    if (nrm) {
      n.fromBufferAttribute(nrm, i);
      n.transformDirection(oldScreen.matrixWorld).transformDirection(headInv);
      accN.add(n);
    }
  }
  let fwd = accN.lengthSq() > 1e-6 ? accN.normalize() : new Vector3(0, 0, 1);
  const size = box.getSize(new Vector3());
  // eixo mais curto do bbox = profundidade do visor; alinha o sentido com a normal média
  const ax = new Vector3(1, 0, 0), ay = new Vector3(0, 1, 0), az = new Vector3(0, 0, 1);
  let depthAx = az;
  if (size.x <= size.y && size.x <= size.z) depthAx = ax;
  else if (size.y <= size.x && size.y <= size.z) depthAx = ay;
  if (fwd.dot(depthAx) < 0) depthAx.multiplyScalar(-1);
  if (Math.abs(fwd.dot(depthAx)) > 0.4) fwd.copy(depthAx);
  const upGuess = new Vector3(0, 1, 0);
  if (Math.abs(fwd.dot(upGuess)) > 0.85) upGuess.set(1, 0, 0);
  const right = new Vector3().crossVectors(upGuess, fwd).normalize();
  const up = new Vector3().crossVectors(fwd, right).normalize();
  return { box, fwd, right, up, size };
}

function coverOldVisorOnBody(body, head, frame) {
  if (!body || !head || !body.material) return;
  const mats = Array.isArray(body.material) ? body.material : [body.material];
  const { box, fwd, right, up } = frame;
  const c = box.getCenter(new Vector3());
  const corners = [
    new Vector3(box.min.x, box.min.y, box.min.z), new Vector3(box.min.x, box.min.y, box.max.z),
    new Vector3(box.min.x, box.max.y, box.min.z), new Vector3(box.min.x, box.max.y, box.max.z),
    new Vector3(box.max.x, box.min.y, box.min.z), new Vector3(box.max.x, box.min.y, box.max.z),
    new Vector3(box.max.x, box.max.y, box.min.z), new Vector3(box.max.x, box.max.y, box.max.z)
  ];
  let rmin = 1e9, rmax = -1e9, umin = 1e9, umax = -1e9, fmin = 1e9, fmax = -1e9;
  for (let i = 0; i < corners.length; i++) {
    const p = corners[i];
    const pr = p.dot(right), pu = p.dot(up), pf = p.dot(fwd);
    if (pr < rmin) rmin = pr; if (pr > rmax) rmax = pr;
    if (pu < umin) umin = pu; if (pu > umax) umax = pu;
    if (pf < fmin) fmin = pf; if (pf > fmax) fmax = pf;
  }
  // encolhe largura/altura para não comer a moldura branca; expande a profundidade p/ cobrir restos 3D
  const shrink = 0.06;
  const localCenter = new Vector3()
    .addScaledVector(right, (rmin + rmax) * 0.5)
    .addScaledVector(up, (umin + umax) * 0.5)
    .addScaledVector(fwd, (fmin + fmax) * 0.5);
  const half = new Vector3(
    (rmax - rmin) * 0.5 * (1 - shrink),
    (umax - umin) * 0.5 * (1 - shrink),
    (fmax - fmin) * 0.5 + 0.03
  );

  mats.forEach((mat) => {
    if (!mat || mat.userData._visorCover) return;
    mat.userData._visorCover = true;
    mat.customProgramCacheKey = () => 'hermes-visor-cover-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uVisorCen = { value: new Vector3() };
      shader.uniforms.uVisorR = { value: new Vector3() };
      shader.uniforms.uVisorU = { value: new Vector3() };
      shader.uniforms.uVisorF = { value: new Vector3() };
      shader.uniforms.uVisorHalf = { value: half.clone() };
      mat.userData.visorUniforms = shader.uniforms;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHermesWorldPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n\tvHermesWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHermesWorldPos;\nuniform vec3 uVisorCen;\nuniform vec3 uVisorR;\nuniform vec3 uVisorU;\nuniform vec3 uVisorF;\nuniform vec3 uVisorHalf;')
        .replace('#include <map_fragment>', `#include <map_fragment>
	{
		vec3 lp = vHermesWorldPos - uVisorCen;
		if (abs(dot(lp, uVisorR)) < uVisorHalf.x && abs(dot(lp, uVisorU)) < uVisorHalf.y && abs(dot(lp, uVisorF)) < uVisorHalf.z) {
			diffuseColor.rgb = vec3(0.02, 0.027, 0.039);
		}
	}`);
    };
    mat.needsUpdate = true;
  });

  const prev = body.onBeforeRender;
  body.onBeforeRender = function () {
    if (typeof prev === 'function') prev.apply(this, arguments);
    const u = (body.material && (Array.isArray(body.material) ? body.material[0] : body.material).userData || {}).visorUniforms;
    if (!u || !u.uVisorCen) return;
    head.updateMatrixWorld(true);
    const mw = head.matrixWorld;
    u.uVisorCen.value.copy(localCenter).applyMatrix4(mw);
    u.uVisorR.value.copy(right).transformDirection(mw);
    u.uVisorU.value.copy(up).transformDirection(mw);
    u.uVisorF.value.copy(fwd).transformDirection(mw);
  };
}

function makeRoundedFaceGeo(w, h, corner) {
  const hw = w / 2, hh = h / 2;
  const r = Math.min(corner, hw * 0.9, hh * 0.9);
  const s = new Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  const geo = new ShapeGeometry(s, 24);
  // ShapeGeometry usa x,y crus como UV; remapear para 0..1.
  const uv = geo.attributes.uv;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  }
  uv.needsUpdate = true;
  // Leve curva cilíndrica, abaulamento em +Z (em direção à câmera após o quaternion).
  const R = Math.max(w * 1.7, 0.5);
  const zEdge = Math.sqrt(Math.max(1e-8, R * R - hw * hw));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    pos.setZ(i, Math.sqrt(Math.max(0, R * R - x * x)) - zEdge);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function makeFacePlate(tex, width, height) {
  const w = Math.max(0.08, width);
  const h = Math.max(0.06, height);
  const geo = makeRoundedFaceGeo(w, h, Math.min(w, h) * 0.34);
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  const mat = new MeshBasicMaterial({
    map: tex,
    color: 0xffffff,
    transparent: false,
    opacity: 1,
    toneMapped: false,
    depthWrite: true,
    depthTest: true,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const mesh = new Mesh(geo, mat);
  mesh.name = 'HermesFaceScreen';
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;
  mesh.userData.isFacePlate = true;

  // Fundo maior e mais recuado: preenche a cavidade do visor (sem o azul da página)
  // e permanece atrás do aro branco.
  const back = new Mesh(makeRoundedFaceGeo(w * 1.18, h * 1.18, Math.min(w, h) * 0.38), new MeshBasicMaterial({
    color: 0x05070a,
    toneMapped: false,
    depthWrite: true,
    depthTest: true,
    side: DoubleSide
  }));
  back.name = 'HermesFacePlateBack';
  back.position.z = -0.028;
  back.renderOrder = 3;
  back.frustumCulled = false;

  const group = new Group();
  group.name = 'HermesFacePlate';
  group.userData.isFacePlate = true;
  group.add(back);
  group.add(mesh);
  return group;
}

function applyFaceToScreen(root, tex) {
  const { head, body, oldScreen } = findGlbVisorParts(root);
  if (!head) return null;
  root.updateMatrixWorld(true);
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  if (oldScreen) oldScreen.visible = false;

  const fit = measureHeadVisor(body, head, oldScreen);
  if (typeof window !== 'undefined') window.__visorFit = fit.dump;

  const fwd = fit.fwd, right = fit.right, up = fit.up;
  const plate = makeFacePlate(tex, fit.width, fit.height);
  plate.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, up, fwd));
  plate.position.copy(fit.place);
  head.add(plate);
  if (typeof window !== 'undefined') window.__facePlate = plate;

  // Shader de cobertura no corpo desligado: o volume pintava a moldura branca.
  // Restos do rosto assado ficam atrás da tela + fundo preto da cavidade.
  return plate;
}

function measureHeadVisor(body, head, oldScreen) {
  head.updateMatrixWorld(true);
  if (body && body.skeleton && body.skeleton.update) body.skeleton.update();
  const headInv = new Matrix4().copy(head.matrixWorld).invert();
  const v = new Vector3();
  const box = new Box3();
  let nHead = 0;
  if (body && body.isSkinnedMesh && body.skeleton && body.geometry) {
    const headIdx = body.skeleton.bones.indexOf(head);
    const pos = body.geometry.attributes.position;
    const sidx = body.geometry.attributes.skinIndex;
    const swgt = body.geometry.attributes.skinWeight;
    if (headIdx >= 0 && pos && sidx && swgt) {
      const step = Math.max(1, Math.floor(pos.count / 4000));
      for (let i = 0; i < pos.count; i += step) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (Math.round(sidx.getComponent(i, k)) === headIdx) w += swgt.getComponent(i, k);
        if (w < 0.45) continue;
        v.fromBufferAttribute(pos, i);
        body.applyBoneTransform(i, v);
        v.applyMatrix4(body.matrixWorld).applyMatrix4(headInv);
        box.expandByPoint(v);
        nHead++;
      }
    }
  }
  const empty = box.isEmpty();
  const size = empty ? new Vector3() : box.getSize(new Vector3());
  const center = empty ? new Vector3() : box.getCenter(new Vector3());
  // Frente = eixo local do Head mais alinhado com +Z do mundo (o modelo olha para a câmera).
  const e = head.matrixWorld.elements;
  const wzX = e[2], wzZ = e[10];
  let fwd = (Math.abs(wzZ) >= Math.abs(wzX))
    ? new Vector3(0, 0, wzZ >= 0 ? 1 : -1)
    : new Vector3(wzX >= 0 ? 1 : -1, 0, 0);
  const up = new Vector3(0, 1, 0);
  const right = new Vector3().crossVectors(up, fwd).normalize();
  up.crossVectors(fwd, right).normalize();

  // O origem do osso Head já cai dentro da abertura do visor (confirmado
  // com um marcador). A tela nova nasce aí, um pouco à frente, no tamanho
  // da abertura — sem usar a bbox (ela inclui orelhas e o fundo do crânio).
  // Mais à frente (perto do aro) e um pouco maior, para preencher a
  // abertura; +X no osso Head aponta para a esquerda da tela.
  const width = 0.66;
  const height = 0.43;
  const place = new Vector3(0.04, 0.088, 0);
  place.addScaledVector(fwd, 0.06);

  const ok = nHead > 20 && size.x > 0.05 && size.y > 0.05 && size.z > 0.05 && size.x < 1.2 && size.y < 1.2;
  const dump = {
    ok, nHead,
    size: empty ? [0, 0, 0] : [+size.x.toFixed(4), +size.y.toFixed(4), +size.z.toFixed(4)],
    center: center.toArray().map((n) => +n.toFixed(4)),
    boxMin: empty ? [0, 0, 0] : box.min.toArray().map((n) => +n.toFixed(4)),
    boxMax: empty ? [0, 0, 0] : box.max.toArray().map((n) => +n.toFixed(4)),
    fwd: fwd.toArray(), width: +width.toFixed(4), height: +height.toFixed(4),
    place: place.toArray().map((n) => +n.toFixed(4)),
    isSkinned: !!(body && body.isSkinnedMesh), hasOld: !!oldScreen
  };
  return { ok, nHead, fwd, right, up, width, height, place, dump };
}

function loadHermesGlb(modelUrl, decoderPath) {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getDracoLoader(decoderPath));
    loader.load(modelUrl, resolve, undefined, reject);
  });
}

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

  const face = createFace({ bg: '#05070a' });
  let R = null;
  const modelRoot = new Group();
  scene.add(modelRoot);
  let mixer = null, clips = {}, currentAction = null, oneShot = null, finishedHooked = false;
  let glbMode = false, bodyReady = false, waveQueued = false, danceClip = '';
  let loadError = null;
  const camera = new PerspectiveCamera(26, 1, 0.1, 50);

  let view = opts.view || 'full';
  let yaw = opts.yaw != null ? opts.yaw : 0.42;
  let state = 'idle', level = 0, lvl = 0;
  let waveT = opts.greet === false ? -1 : 0;   // aceno ao abrir
  const s = { lx: 0, ly: 0, blink: 0, brow: 0, open: 1, happy: 0, headX: 0, headY: 0, headZ: 0, curl: 0.95, lift: 0, sway: 0, read: 0 };
  let nextBlink = 0.9, blinkT = -1, lookT = 0, lookX = 0, lookY = 0;
  let reading = 0; // 0 parado, 1 segura o papel, 2 lendo ativo (voz ou aba)
  const scan = { line: 0, t: 0, hold: 0, lx: 0 };
  let holdTune = null, paperCount = 0, paperAim = null;
  let pickU = 0, pickDir = 0, headU = 0, leanU = 0; // 0 ocioso, 1 lendo; head/tronco atrasam um tempo
  const PICK_UP = 1.55, PICK_DOWN = 1.4;
  const dance = { on: false, kind: '', t: 0, p: 0, dur: 0, dir: 0, hold: false, psi: 0, F: null };
  let lastKind = '';
  let nextSpin = rnd(8, 12);          // primeiro giro cedo; os seguintes a cada 20–40 s
  const gest = { n: '', t: 0, d: 0 };
  let nextGest = rnd(4, 8);
  let raf = 0, running = false, lastT = 0, t = 0, disposed = false, visible = true, frozen = false;

  function desiredLoopClip() {
    if (state === 'speak') return 'speak';
    if (state === 'think') return 'think';
    return 'idle';
  }
  function onShotDone(e) {
    if (!e || e.action !== currentAction) return;
    oneShot = null;
    danceClip = '';
    if (dance.on && !dance.hold) { dance.on = false; dance.dir = 0; dance.F = null; }
    playLoop(desiredLoopClip(), 0.2);
  }
  function playLoop(name, fade) {
    if (!mixer || !clips[name]) return;
    if (oneShot) return;
    const act = mixer.clipAction(clips[name]);
    if (currentAction === act && act.isRunning()) return;
    act.enabled = true;
    act.paused = false;
    act.setLoop(LoopRepeat);
    act.clampWhenFinished = false;
    act.reset();
    act.fadeIn(fade || 0.2);
    if (currentAction && currentAction !== act) currentAction.crossFadeTo(act, fade || 0.2, false);
    act.play();
    currentAction = act;
  }
  function playOnce(name) {
    if (!mixer || !clips[name]) return;
    const act = mixer.clipAction(clips[name]);
    act.enabled = true;
    act.paused = false;
    act.setLoop(LoopOnce, 0);
    act.clampWhenFinished = true;
    act.reset();
    act.fadeIn(0.12);
    if (currentAction && currentAction !== act) currentAction.crossFadeTo(act, 0.12, false);
    act.play();
    currentAction = act;
    oneShot = name;
    if (!finishedHooked) { mixer.addEventListener('finished', onShotDone); finishedHooked = true; }
  }
  function stepGlb(dt) {
    const mm = reduce ? 0.25 : 1;
    const yawIdle = yaw + Math.sin(t * 0.45) * 0.05 * mm + (state === 'listen' ? -0.12 : 0);
    modelRoot.rotation.y = yawIdle;
    if ((state === 'speak' || state === 'think') && oneShot && String(oneShot).indexOf('dance') === 0 && !dance.hold) {
      oneShot = null; danceClip = ''; dance.on = false;
      playLoop(desiredLoopClip(), 0.15);
    }
    if (waveQueued) { waveQueued = false; playOnce('wave'); }
    if (dance.on) {
      const k = dance.kind === 'step' ? 'dance_step' : dance.kind === 'meia' ? 'dance_meia' : 'dance_giro';
      if (danceClip !== k) { danceClip = k; playOnce(k); }
    }
    if (!oneShot) playLoop(desiredLoopClip(), 0.25);
    if (mixer) mixer.update(dt);
  }
  function addGroundShadow(parent) {
    const sc = document.createElement('canvas'); sc.width = sc.height = 128;
    const sg = sc.getContext('2d'); const gr = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
    const shTex = new CanvasTexture(sc);
    const shadow = new Mesh(new PlaneGeometry(1.5, 1.1), new MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.002, 0.05); parent.add(shadow);
    return shTex;
  }
  let shadowTex = null;
  const ready = (async function mountBody() {
    const base = opts.base || defaultAssetBase();
    const modelUrl = opts.model || (base + 'hermes-rigged.glb');
    const decoderPath = opts.decoderPath || (base + 'draco/');
    try {
      const gltf = await loadHermesGlb(modelUrl, decoderPath);
      const root = gltf.scene || gltf.scenes[0];
      modelRoot.add(root);
      mixer = new AnimationMixer(root);
      (gltf.animations || []).forEach((c) => { if (c && c.name) clips[c.name] = c; });
      playLoop('idle', 0.01);
      if (mixer) mixer.update(0);
      root.updateMatrixWorld(true);
      if (!applyFaceToScreen(root, face.tex)) throw new Error('Head/visor não encontrado no GLB');
      shadowTex = addGroundShadow(modelRoot);
      glbMode = true;
      bodyReady = true;
      fit();
    } catch (err) {
      loadError = err;
      try { console.warn('Hermes GLB indisponível, usando avatar procedural.', err); } catch (e) { /* ignore */ }
      R = buildRobot(face);
      modelRoot.add(R.root);
      bodyReady = true;
      glbMode = false;
      fit();
    }
  })();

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
    lastT = now;
    step(dt);
    renderer.render(scene, camera);
    if (running) raf = requestAnimationFrame(frame);
  }

  // O passinho NÃO é bloqueado por prefers-reduced-motion (no Windows, "Efeitos de
  // animação" desligado ativa isso). Com reduced-motion ele fica mais suave (amplitude menor).
  // `force` (botão da prévia) dança mesmo no meio de um aceno ou gesto.
  function startSpin(force, kind) {
    if (dance.on) return;
    if (!force && (calm || state !== 'idle' || waveT >= 0 || reading || pickU > 0.05)) return;
    gest.n = ''; gest.t = 0;
    let k = kind && DANCES[kind] ? kind : '';
    if (!k) { do { k = DANCE_KEYS[Math.floor(Math.random() * DANCE_KEYS.length)]; } while (k === lastKind && DANCE_KEYS.length > 1); }
    lastKind = k;
    dance.on = true; dance.kind = k; dance.t = 1e-4; dance.p = 0; dance.dur = DANCES[k].dur; dance.dir = 0; dance.hold = !!force; dance.F = null; dance.psi = 0;
    nextSpin = rnd(20, 40);
  }
  const GESTS = { nod: 1.7, tilt: 2.6, shrug: 1.3, tap: 1.6, look: 2.8, arm: 2.2 };
  function startGesture(n) { gest.n = n; gest.t = 0; gest.d = GESTS[n]; }

  function step(dt) {
    t += dt;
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

    // passinho de dança de vez em quando — só dispara sozinho no ocioso. O timer continua contando
    // durante gestos. Se o estado mudar no meio de um passinho automático, ele termina (ou desfaz) rápido.
    if (!dance.on) {
      if (state === 'idle' && !calm) {
        nextSpin -= dt;
        if (nextSpin <= 0 && waveT < 0) startSpin(false);
      }
    } else {
      if ((state !== 'idle' || reading || pickU > 0.05) && !dance.hold && !dance.dir) dance.dir = dance.t / dance.dur < 0.2 ? -2.4 : 2.4;
      dance.t += dt * (dance.dir || 1);
      if (dance.t >= dance.dur || dance.t <= 0) { dance.on = false; dance.dir = 0; dance.hold = false; dance.psi = 0; dance.F = null; }
      else { dance.p = dance.t / dance.dur; dance.F = danceFrame(dance.kind, dance.p, reduce ? 0.65 : 1); dance.psi = dance.F.psi; }
    }
    const F = dance.on ? dance.F : null;
    const spinning = dance.on;
    if (F) { happy = Math.max(happy, F.happy); brow += F.brow; tx *= 0.3; ty *= 0.3; }

    // gestos sutis no ocioso
    let tapA = 0, shrug = 0, armG = 0;
    if (gest.n === '') {
      if (state === 'idle' && !reading && pickU < 0.05 && !spinning && waveT < 0 && !calm && !reduce) {
        nextGest -= dt;
        if (nextGest <= 0) { const names = Object.keys(GESTS); startGesture(names[Math.floor(Math.random() * names.length)]); nextGest = rnd(6, 12); }
      }
    } else {
      gest.t += dt * (state !== 'idle' || reading ? 3 : 1);
      const p = gest.t / gest.d, e = Math.sin(Math.PI * Math.min(1, p));
      if (gest.t >= gest.d) { gest.n = ''; }
      else if (gest.n === 'nod') { hx += Math.max(0, Math.sin(p * Math.PI * 4)) * 0.2; brow += 0.2 * e; }
      else if (gest.n === 'tilt') { hz += 0.17 * e; hy += 0.12 * e; brow += 0.5 * e; }
      else if (gest.n === 'shrug') { shrug = e; hx -= 0.05 * e; happy = Math.max(happy, 0.6 * e); }
      else if (gest.n === 'tap') { tapA = Math.max(0, Math.sin(p * Math.PI * 6)) * 0.24; }
      else if (gest.n === 'look') { const q = Math.sin(p * Math.PI * 2); tx = q * 0.85; hy += q * 0.22; }
      else if (gest.n === 'arm') { armG = e; brow += 0.3 * e; hz += 0.05 * e; }
    }

    // pega / guarda o papel (1.4–1.55 s, ease-in-out; cabeça atrasada em relação às mãos)
    if (pickDir === 1) {
      pickU = Math.min(1, pickU + dt / (reduce ? 0.45 : PICK_UP));
      if (pickU >= 1) { pickU = 1; pickDir = 0; }
    } else if (pickDir === -1) {
      pickU = Math.max(0, pickU - dt / (reduce ? 0.4 : PICK_DOWN));
      if (pickU <= 0) { pickU = 0; pickDir = 0; }
    } else if (reading && pickU < 1) pickDir = 1;
    else if (!reading && pickU > 0) pickDir = -1;
    const u = pickU; // o ease fica nos trechos (sst); o relógio linear deixa a pegada aparecer cedo
    headU = damp(headU, u, 4.0, dt);           // a cabeça segue as mãos um tempo depois
    leanU = damp(leanU, u, 5.2, dt);
    s.read = u;
    const canScan = u > 0.92 && headU > 0.8 && pickDir === 0 && !!reading;
    if (u > 0.12) {
      happy = 0;
      open = lerp(1, 0.72, headU);
      brow = lerp(0, -0.18, headU);
      // ~25° locais: olha o papel, mas o rosto ainda aparece no três quartos
      hx = (0.436 + (reading === 2 ? 0.03 : 0)) * headU + Math.sin(t * 1.15) * 0.012 * headU;
      hy = 0.08 * headU;             // leve virada
      hz = 0.12 * headU;             // cabeça um pouco de lado (assimetria)
      if (u < 0.45) { tx = 0.08 * sst(0.12, 0.28, u); ty = 0.70; }
      else { tx = 0; ty = 0.94; }
      if (canScan && !reduce) {
        if (scan.hold > 0) {
          scan.hold -= dt;
          tx = scan.lx;
          ty = 0.90 + scan.line * 0.04;
        } else {
          scan.t += dt;
          const dur = (reading === 2 ? 2.0 : 2.6) + scan.line * 0.12;
          const p = Math.min(1, scan.t / dur);
          const e = p < 0.08 ? 0 : p > 0.92 ? 1 : (p - 0.08) / 0.84;
          const ease = e * e * (3 - 2 * e);
          const amp = reading === 2 ? 0.14 : 0.10;
          scan.lx = -amp * 0.5 + amp * ease;
          tx = scan.lx;
          ty = 0.90 + scan.line * 0.04;
          if (p >= 1) {
            scan.t = 0;
            if (blinkT < 0 && Math.random() < 0.8) { blinkT = 0; nextBlink = 1.8 + Math.random() * 2.4; }
            scan.line = (scan.line + 1) % 3;
            scan.hold = 0.2 + Math.random() * 0.22;
          }
        }
      }
    }

    s.lx = damp(s.lx, tx, 7, dt); s.ly = damp(s.ly, ty, 7, dt);
    s.brow = damp(s.brow, brow, 8, dt); s.open = damp(s.open, open, 10, dt); s.happy = damp(s.happy, happy, 9, dt);
    s.headX = damp(s.headX, hx, 5, dt); s.headY = damp(s.headY, hy, 4, dt); s.headZ = damp(s.headZ, hz, 4, dt);
    s.lift = damp(s.lift, shrug, 10, dt);

    const drawFace = () => face.draw({ mode: state, lx: s.lx, ly: s.ly, blink: s.blink, mouth: state === 'speak' ? lvl : 0, happy: s.happy, brow: s.brow, open: s.open, read: s.read, t });
    if (!bodyReady) { drawFace(); return; }
    if (glbMode) { stepGlb(dt); drawFace(); return; }

    // corpo: respiração + balanço; a dança move o corpo todo (agachar, quadril, tronco, giro)
    const br = Math.sin(t * 1.6) * m;
    const shift = Math.sin(t * 0.21) * 0.012 * m;
    const bx = F ? F.bx : 0, bz = F ? F.bz : 0, by = (F ? F.by : 0) - 0.01, psi = F ? F.psi : 0;
    R.body.position.set(bx, by, bz);
    R.body.rotation.y = psi;
    R.hip.rotation.set((F ? F.hx : 0) + 0.04 * leanU, F ? F.hy : 0, (F ? F.hz : 0) + Math.sin(t * 0.8) * 0.012 * m + shift * 0.8);
    R.spine.rotation.set((F ? F.sx : 0) + 0.155 * leanU, F ? F.sy : 0, (F ? F.sz : 0) + 0.02 * leanU); // ~9° à frente
    R.up.position.y = -0.9 + br * 0.012;
    R.torso.scale.set(1 + br * 0.006, 1 + br * 0.01, 1 + br * 0.006);
    const yawIdle = yaw + Math.sin(t * 0.45) * 0.05 * m + (state === 'listen' ? -0.12 : 0);
    R.root.rotation.y = lerp(yawIdle, 0.40, leanU); // ~23°, três quartos — borda da folha visível
    // a cabeça acompanha um pouco a varredura dos olhos + a respiração
    R.head.rotation.set(
      s.headX + Math.sin(t * 1.6 + 0.6) * 0.01 * m + s.ly * 0.03 * headU + (F ? F.hdx : 0),
      s.headY + s.lx * 0.10 * headU + (F ? F.hdy : 0),
      s.headZ + (F ? F.hdz : 0)
    );
    // pernas: IK até os pés (no chão), compensando a posição/giro do corpo
    const cs = Math.cos(psi), sn = Math.sin(psi);
    R.legs.forEach((Lg, i) => {
      const f = F && F.feet[i];
      const fx = f ? f.x : REST_FEET[i].x, fz = f ? f.z : REST_FEET[i].z;
      const lift = f ? f.lift : 0, heel = f ? f.heel : 0, yw = f ? f.yaw : 0;
      const dx = fx - bx, dz = fz - bz;
      _T.set(dx * cs - dz * sn - Lg.s * HIP_X, ANKLE_Y + lift - by - HIP_Y, dx * sn + dz * cs);
      solveLeg(Lg, _T, yw, heel, i === 1 ? tapA : 0);
    });
    // braços: pose de repouso (direito na cintura, esquerdo solto/gesticulando/acenando) misturada com a pose da dança
    R.armR.shoulder.position.y = 0.17 + s.lift * 0.035;
    R.armL.shoulder.position.y = 0.17 + s.lift * 0.035;
    const talk = state === 'speak' ? lvl : 0;
    const wv = Math.sin(waveT * 9) * wave;
    const bob = u * (reading === 2 ? Math.sin(t * 2.15) * 0.028 : Math.sin(t * 1.35) * 0.016);
    const sway = u * Math.sin(t * 0.85) * 0.018;
    // pose relaxada, cotovelos perto das costelas, papel na altura do peito/barriga
    const hold = Object.assign({ sx: -1.58 + bob * 0.5, out: 0.17, ex: 0.10, bend: 0.82, curl: 0.75, sy: 0.06, ey: -0.14, hx: 0.70, hy: 0.40, hz: 0.80, py: 0.02, pz: 0.62, prx: -0.28, prz: -0.04, gripMode: 0, paperYaw: 0.22, paperTilt: 0.96, paperTip: 0.26 }, holdTune || {});
    const grabR = { sx: -0.28, out: 0.84, ex: -0.12, bend: 1.62, curl: 0.55 };
    let restR = { sx: 0.12, out: 0.62 - br * 0.01, ex: -0.25, bend: 1.75, curl: 1.0 };
    let restL = {
      sx: lerp(-0.12 - talk * 0.25 - armG * 0.2, 0.3, wave),
      out: lerp(0.16 + br * 0.01 + talk * 0.2 + s.lift * 0.1 + armG * 0.22, 2.25, wave),
      ex: lerp(-0.35 - talk * 0.5 - armG * 0.9, 0, wave),
      bend: lerp(0.08 - talk * 0.1, -(0.7 + wv * 0.4), wave),
      curl: lerp(0.95 - talk * 0.5 - armG * 0.6, 0.12, wave)
    };
    const mix = (a, b, w) => ({
      sx: lerp(a.sx, b.sx, w), out: lerp(a.out, b.out, w),
      ex: lerp(a.ex, b.ex, w), bend: lerp(a.bend, b.bend, w), curl: lerp(a.curl, b.curl, w)
    });
    const wLift = sst(0.22, 0.70, u);
    const wLiftEase = wLift + Math.sin(wLift * Math.PI) * 0.08 * (wLift > 0 && wLift < 1 ? 1 : 0); // leve overshoot
    // assimetria: a esquerda um pouco mais alta, a direita um pouco mais à frente
    const holdR = Object.assign({}, hold, { sx: hold.sx - 0.06 + sway, bend: hold.bend + 0.04, out: hold.out + 0.02 });
    const holdL = Object.assign({}, hold, { sx: hold.sx - 0.02 - sway * 0.4, bend: hold.bend - 0.06, out: hold.out + 0.04 });
    const poseR = (u < 0.24)
      ? mix(restR, grabR, sst(0.0, 0.24, u))
      : mix(grabR, holdR, Math.min(1, wLiftEase));
    const poseL = mix(restL, holdL, sst(0.50, 0.86, u));
    restR = poseR;
    restL = poseL;
    const poseArm = (arm, rest, A) => {
      const w = A ? A.w : 0, sg = arm.s;
      arm.shoulder.rotation.set(lerp(rest.sx, A ? A.sx : 0, w), 0, sg * lerp(rest.out, A ? A.out : 0, w));
      arm.elbow.rotation.set(lerp(rest.ex, A ? A.ex : 0, w), 0, -sg * lerp(rest.bend, A ? A.bend : 0, w));
      const c = lerp(rest.curl, A ? A.curl : 0, w);
      arm.fingers.forEach((f) => { f[0].rotation.z = -sg * c * 1.15; f[1].rotation.z = -sg * c * 1.25; });
    };
    poseArm(R.armR, restR, F && F.aR);
    poseArm(R.armL, restL, F && F.aL);
    const wHoldR = sst(0.22, 0.70, u);
    const wHoldL = sst(0.50, 0.86, u);
    if (u > 0.01) {
      const sy = (hold.sy || 0) * wHoldR, ey = (hold.ey || 0) * wHoldR;
      R.armR.shoulder.rotation.y = sy;
      R.armL.shoulder.rotation.y = -((hold.sy || 0) * wHoldL);
      R.armR.elbow.rotation.y = ey;
      R.armL.elbow.rotation.y = -((hold.ey || 0) * wHoldL);
    }
    R.armR.shoulder.position.y = 0.17 + s.lift * 0.035 - 0.055 * wHoldR;
    R.armL.shoulder.position.y = 0.17 + s.lift * 0.035 - 0.025 * wHoldL; // ombro esquerdo um pouco mais alto, ambos mais baixos para compensar o alcance
    const rw = F && F.aR ? F.aR.w : 0;
    const hrx = hold.hx || 0, hry = hold.hy || 0, hrz = hold.hz || 0;
    R.armR.hand.rotation.set(
      lerp(0, hrx, wHoldR),
      lerp(0, hry, wHoldR),
      lerp(0.3 * (1 - rw), hrz, wHoldR)
    );
    R.armL.hand.rotation.set(
      lerp(0, hrx, wHoldL),
      lerp(lerp(0, 0.4, wave), -hry, wHoldL),
      lerp(wv * 0.2 * wave + Math.sin(t * 7) * talk * 0.15 + Math.sin(t * 8) * armG * 0.25, -hrz, wHoldL)
    );
    const poseThumb = (arm, w) => {
      const sg = arm.s;
      arm.thumb.rotation.x = lerp(-0.5, -0.2, w);
      arm.thumb.rotation.y = lerp(0, sg * 0.35, w);
      arm.thumb.rotation.z = lerp(sg * 0.7, sg * 0.45, w);
    };
    poseThumb(R.armR, wHoldR);
    poseThumb(R.armL, wHoldL);

    // papel 3D: nasce no bolso, sobe com a mão direita; no hold, posição e orientação
    // vêm do par de mãos + da inclinação do tronco (não é uma placa independente).
    if (R.paper) {
      const P = R.paper.group;
      const paperVis = sst(0.14, 0.28, u);
      const paperToHold = sst(0.55, 0.88, u);
      P.visible = paperVis > 0.02;
      P.scale.setScalar(Math.max(0.001, paperVis));
      R.root.updateMatrixWorld(true);
      // pontos de pegada (um pouco para a palma, não no pulso)
      _pR.set(0, -0.07, 0.01); R.armR.hand.localToWorld(_pR);
      _pL.set(0, -0.07, 0.01); R.armL.hand.localToWorld(_pL);
      _pM.copy(_pR).add(_pL).multiplyScalar(0.5);
      // eixos: a frente da folha (+Z) aponta para os olhos; o topo fica o mais perto da cabeça possível
      R.torso.getWorldDirection(_fwdA);
      _upA.set(0, 1, 0);
      _pE.set(0, 0, 0.4655); R.head.localToWorld(_pE);
      _xA.copy(_pL).sub(_pR);
      if (_xA.lengthSq() < 1e-8) _xA.set(1, 0, 0); else _xA.normalize();
      // normal = direção papel → olhos, projetada no plano perpendicular às mãos
      _zA.copy(_pE).sub(_pM);
      if (_zA.lengthSq() < 1e-8) _zA.copy(_upA); else _zA.normalize();
      _zA.addScaledVector(_xA, -_zA.dot(_xA));
      if (_zA.lengthSq() < 1e-8) _zA.copy(_upA); else _zA.normalize();
      // com a normal já apontando aos olhos, as duas bordas ficam quase à mesma
      // distância da cabeça — "mais perto dos olhos" é degenerado e vira o papel ao acaso.
      // topo = borda do lado do tronco (menor projeção em +frente), desempate pela mais alta.
      _yA.copy(_zA).cross(_xA);
      if (_yA.lengthSq() < 1e-8) _yA.copy(_upA); else _yA.normalize();
      const halfH = (R.paper.height || 0.48) * 0.5;
      _dir.copy(_pM).addScaledVector(_yA, halfH);
      _th.copy(_pM).addScaledVector(_yA, -halfH);
      const fwdA0 = _fwdA.dot(_dir), fwdB0 = _fwdA.dot(_th);
      const bodySideA = fwdA0 < fwdB0 || (Math.abs(fwdA0 - fwdB0) < 1e-6 && _dir.y >= _th.y);
      if (!bodySideA) _yA.multiplyScalar(-1);
      _xA.copy(_yA).cross(_zA).normalize();
      _yA.copy(_zA).cross(_xA).normalize();
      // levanta o topo (perto do rosto) e abaixa a borda de baixo (mais à frente)
      const tip = hold.paperTip != null ? hold.paperTip : 0.26;
      _yA.applyAxisAngle(_xA, tip);
      _zA.applyAxisAngle(_xA, tip);
      _yA.normalize(); _zA.normalize();
      _m4.makeBasis(_xA, _yA, _zA);
      _qP.setFromRotationMatrix(_m4);
      // distancia de leitura: mantém a folha à frente do peito (~1.5x)
      _pM.addScaledVector(_fwdA, 0.06);
      const nrm = _zA.clone(), toE = _pE.clone().sub(_pM).normalize();
      const ang = Math.acos(Math.max(-1, Math.min(1, nrm.dot(toE)))) * 180 / Math.PI;
      const topPt = _pM.clone().addScaledVector(_yA, halfH);
      const botPt = _pM.clone().addScaledVector(_yA, -halfH);
      paperAim = {
        angleDeg: +ang.toFixed(1),
        normal: { x: +_zA.x.toFixed(3), y: +_zA.y.toFixed(3), z: +_zA.z.toFixed(3) },
        toEyes: { x: +toE.x.toFixed(3), y: +toE.y.toFixed(3), z: +toE.z.toFixed(3) },
        topCloserToEyes: topPt.distanceTo(_pE) < botPt.distanceTo(_pE),
        topHigher: topPt.y > botPt.y,
        bottomFartherOut: botPt.dot(_fwdA) > topPt.dot(_fwdA)
      };
      // bottomFartherOut: distância no eixo para frente do torso
      const topFwd = _fwdA.dot(topPt), botFwd = _fwdA.dot(botPt);
      paperAim.bottomFartherOut = botFwd > topFwd;
      paperAim.topFwd = +topFwd.toFixed(3);
      paperAim.botFwd = +botFwd.toFixed(3);
      const midLocal = R.torso.worldToLocal(_pM.clone());
      R.torso.getWorldQuaternion(_qs);
      const holdQ = _qt.copy(_qs).invert().multiply(_qP);
      // carregando: segue a mão direita desde o bolso
      R.armR.hand.getWorldPosition(_hp);
      const hl = R.torso.worldToLocal(_hp.clone());
      const pocketX = -0.32, pocketY = -0.34, pocketZ = 0.22;
      const toHand = sst(0.16, 0.36, u);
      const carryX = lerp(pocketX, hl.x + 0.04, toHand);
      const carryY = lerp(pocketY, hl.y + 0.05, toHand);
      const carryZ = lerp(pocketZ, hl.z + 0.08, toHand);
      const overY = Math.sin(paperToHold * Math.PI) * 0.03;
      P.position.set(
        lerp(carryX, midLocal.x, paperToHold),
        lerp(carryY, midLocal.y, paperToHold) + overY,
        lerp(carryZ, midLocal.z, paperToHold)
      );
      P.rotation.set(-0.12, 0.18, -0.28);
      if (paperToHold > 0.001) {
        _qh.copy(P.quaternion);
        P.quaternion.slerpQuaternions(_qh, holdQ, paperToHold);
      }
      // mãos: polegar na frente da folha, dedos atrás, pegando a borda
      if (paperToHold > 0.2) {
        // reler eixos da folha (o slerp não deve tê-los destruído em _qP)
        _xA.set(1, 0, 0).applyQuaternion(_qP);
        _yA.set(0, 1, 0).applyQuaternion(_qP);
        _zA.set(0, 0, 1).applyQuaternion(_qP);
        const alignGrip = (arm, w, sign) => {
          if (w < 0.01) return;
          const mode = hold.gripMode == null ? 4 : hold.gripMode;
          const xH = _fwdA, yH = _upA, zH = _dir;
          if (mode === 0) return; // fica no euler da pose
          if (mode === 1) {
            if (sign < 0) {
              xH.copy(_zA);
              yH.copy(_yA).addScaledVector(_zA, 0.28).normalize();
            } else {
              xH.copy(_zA).multiplyScalar(-1);
              yH.copy(_yA).addScaledVector(_zA, 0.28).normalize();
            }
            zH.copy(xH).cross(yH).normalize();
            yH.copy(zH).cross(xH).normalize();
          } else if (mode === 2) {
            // invertido
            if (sign < 0) {
              xH.copy(_zA).multiplyScalar(-1);
              yH.copy(_yA).addScaledVector(_zA, -0.2).normalize();
            } else {
              xH.copy(_zA);
              yH.copy(_yA).addScaledVector(_zA, -0.2).normalize();
            }
            zH.copy(xH).cross(yH).normalize();
            yH.copy(zH).cross(xH).normalize();
          } else if (mode === 3) {
            zH.copy(_zA);
            yH.copy(_yA);
            xH.copy(yH).cross(zH).normalize();
            if (sign > 0) xH.multiplyScalar(-1);
            yH.copy(zH).cross(xH).normalize();
          } else {
            // modo 4: pulsos acompanham o plano da folha — dedos na borda inclinada, polegar na frente
            yH.copy(_yA).addScaledVector(_zA, 0.18).normalize();
            zH.copy(_zA);
            xH.copy(yH).cross(zH).normalize();
            if (sign > 0) xH.multiplyScalar(-1);
            zH.copy(xH).cross(yH).normalize();
            yH.copy(zH).cross(xH).normalize();
          }
          _m4.makeBasis(xH, yH, zH);
          _qd.setFromRotationMatrix(_m4);
          arm.hand.parent.updateMatrixWorld(true);
          arm.hand.parent.getWorldQuaternion(_qs);
          _qh.copy(_qs).invert().multiply(_qd);
          arm.hand.quaternion.slerp(_qh, Math.min(1, w));
        };
        alignGrip(R.armR, (paperToHold - 0.2) / 0.8 * wHoldR, -1);
        alignGrip(R.armL, (paperToHold - 0.2) / 0.8 * wHoldL, +1);
      }
      if (paperCount !== R.paper.count) { R.paper.count = paperCount; R.paper.draw(paperCount); }
    }

    // anéis das orelhas pulsam com a voz / ao ouvir
    const glow = state === 'speak' ? 0.6 + lvl * 0.4 : state === 'listen' ? 0.7 + Math.sin(t * 5) * 0.3 : state === 'think' ? 0.6 + Math.sin(t * 3) * 0.25 : 0.9;
    R.rings.forEach((r) => { r.material.opacity = glow; });
    face.draw({ mode: state, lx: s.lx, ly: s.ly, blink: s.blink, mouth: state === 'speak' ? lvl : 0, happy: s.happy, brow: s.brow, open: s.open, read: s.read, t });
  }

  function start() { if (!running && !disposed && !frozen) { running = true; lastT = 0; raf = requestAnimationFrame(frame); } }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  function onVis() { if (document.hidden) stop(); else if (visible) start(); }
  document.addEventListener('visibilitychange', onVis);
  start();

  return {
    canvas: cv,
    ready,
    get glb() { return glbMode; },
    get loadError() { return loadError; },
    setState(next) { if (next && next !== state) { state = String(next); if (state === 'listen') { blinkT = 0; } } },
    setLevel(v) { level = Math.max(0, Math.min(1, Number(v) || 0)); },
    setReading(v) {
      let next = 0;
      if (v === 'ativo' || v === 2 || v === '2') next = 2;
      else if (v === '1' || v === 1 || v === true || v === 'lendo') next = 1;
      if (next && !reading) { if (pickU < 0.995) pickDir = 1; }
      else if (!next && reading) { if (pickU > 0.005) pickDir = -1; }
      reading = next;
    },
    restartPickup() {
      pickU = 0; headU = 0; leanU = 0; pickDir = 1;
      if (!reading) reading = 1;
      scan.t = 0; scan.line = 0; scan.hold = 0; scan.lx = 0;
    },
    restartPutaway() {
      pickU = 1; headU = 1; leanU = 1; pickDir = -1; reading = 0;
    },
    setPaperCount(n) { paperCount = Math.max(0, Number(n) || 0); },
    setHoldTune(o) { holdTune = o || null; },
    wave() { waveT = 0; if (glbMode) waveQueued = true; },
    spin(kind) { startSpin(true, kind); },
    dance(kind) { startSpin(true, kind); },
    advance(dt) { step(dt); },
    gesture(n) { if (GESTS[n]) startGesture(n); },
    setSpinTimer(sec) { nextSpin = sec; },
    get debug() { return { spinning: dance.on, spinAngle: dance.psi, nextSpin: nextSpin, gesture: gest.n, reduced: reduce, spinDur: dance.dur || 0, kind: dance.kind, p: dance.p, kinds: DANCE_KEYS.slice(), lastKind: lastKind, pickU, pickDir, headU, leanU, reading }; },
    // medições para os testes: pé abaixo do chão? mão dentro do corpo?
    probe() {
      if (!R) {
        modelRoot.updateMatrixWorld(true);
        return { footMinY: 0, feetY: [0, 0], hands: [], psi: dance.psi, p: dance.p, glb: true };
      }
      R.root.updateMatrixWorld(true);
      const fy = R.feet.map((f) => new Box3().setFromObject(f).min.y);
      const hp = new Vector3(), res = [];
      [R.armR, R.armL].forEach((a) => { a.hand.getWorldPosition(hp); const l = R.torso.worldToLocal(hp.clone()); const hd = R.head.worldToLocal(hp.clone()); res.push({ torso: Math.abs(l.x) < 0.33 && Math.abs(l.y) < 0.28 && l.z > -0.22 && l.z < 0.22, head: Math.abs(hd.x) < 0.6 && Math.abs(hd.y) < 0.44 && Math.abs(hd.z) < 0.42 }); });
      return { footMinY: Math.min(fy[0], fy[1]), feetY: fy, hands: res, psi: dance.psi, p: dance.p };
    },
    getPose() {
      if (!R) return { glb: true, clocks: { t: +t.toFixed(3) }, face: { lx: +s.lx.toFixed(3), ly: +s.ly.toFixed(3), open: +s.open.toFixed(3), happy: +s.happy.toFixed(3), read: +s.read.toFixed(3) } };
      R.root.updateMatrixWorld(true);
      const rad = (e) => ({ x: +e.x.toFixed(4), y: +e.y.toFixed(4), z: +e.z.toFixed(4) });
      const deg = (e) => ({ x: +(e.x * 180 / Math.PI).toFixed(2), y: +(e.y * 180 / Math.PI).toFixed(2), z: +(e.z * 180 / Math.PI).toFixed(2) });
      const wp = (o) => { const v = new Vector3(); o.getWorldPosition(v); return { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3) }; };
      const lp = (o, parent) => { const v = new Vector3(); o.getWorldPosition(v); return (() => { const w = parent.worldToLocal(v); return { x: +w.x.toFixed(3), y: +w.y.toFixed(3), z: +w.z.toFixed(3) }; })(); };
      const we = (o) => {
        const q = new Quaternion(); o.getWorldQuaternion(q);
        const e = new Euler().setFromQuaternion(q, 'XYZ');
        return { rad: rad(e), deg: deg(e) };
      };
      const facePt = new Vector3(0, 0, 0.4655); R.head.localToWorld(facePt);
      return {
        clocks: { pickU: +pickU.toFixed(3), headU: +headU.toFixed(3), leanU: +leanU.toFixed(3), pickDir, reading, t: +t.toFixed(3) },
        face: { lx: +s.lx.toFixed(3), ly: +s.ly.toFixed(3), open: +s.open.toFixed(3), happy: +s.happy.toFixed(3), read: +s.read.toFixed(3), headXrad: +s.headX.toFixed(4), headXdeg: +(s.headX * 180 / Math.PI).toFixed(2) },
        local: {
          root: { rad: rad(R.root.rotation), deg: deg(R.root.rotation) },
          hip: { rad: rad(R.hip.rotation), deg: deg(R.hip.rotation) },
          spine: { rad: rad(R.spine.rotation), deg: deg(R.spine.rotation) },
          head: { rad: rad(R.head.rotation), deg: deg(R.head.rotation) },
          // sem junta de pescoço: o "neck" é um cilindro no torso; pitch extra vai na cabeça + spine
          armR: { shoulder: { rad: rad(R.armR.shoulder.rotation), deg: deg(R.armR.shoulder.rotation) }, elbow: { rad: rad(R.armR.elbow.rotation), deg: deg(R.armR.elbow.rotation) } },
          armL: { shoulder: { rad: rad(R.armL.shoulder.rotation), deg: deg(R.armL.shoulder.rotation) }, elbow: { rad: rad(R.armL.elbow.rotation), deg: deg(R.armL.elbow.rotation) } },
          paper: R.paper ? { pos: { x: +R.paper.group.position.x.toFixed(3), y: +R.paper.group.position.y.toFixed(3), z: +R.paper.group.position.z.toFixed(3) }, rot: { rad: rad(R.paper.group.rotation), deg: deg(R.paper.group.rotation) }, scale: +R.paper.group.scale.x.toFixed(3) } : null
        },
        world: {
          head: we(R.head), spine: we(R.spine), hip: we(R.hip),
          paper: R.paper ? wp(R.paper.group) : null,
          face: { x: +facePt.x.toFixed(3), y: +facePt.y.toFixed(3), z: +facePt.z.toFixed(3) },
          handR: wp(R.armR.hand), handL: wp(R.armL.hand),
          handR_torso: lp(R.armR.hand, R.torso), handL_torso: lp(R.armL.hand, R.torso),
          elbowR_torso: lp(R.armR.elbow, R.torso), elbowL_torso: lp(R.armL.elbow, R.torso)
        },
        paperAim: paperAim
      };
    },
    settleRead() {
      pickU = 1; headU = 1; leanU = 1; pickDir = 0;
      if (!reading) reading = 1;
      s.read = 1; s.happy = 0; s.open = 0.70; s.brow = -0.28;
      s.lx = 0; s.ly = 0.96;
      s.headX = 0.436; s.headY = 0.08; s.headZ = 0.12;
      scan.t = 0; scan.line = 1; scan.hold = 99; scan.lx = 0;
      step(1 / 30);
    },
    setView(v) { view = v === 'bust' ? 'bust' : 'full'; fit(); },
    setYaw(v) { yaw = v; },
    setVisible(v) { visible = !!v; if (frozen) { stop(); return; } if (visible && !document.hidden) start(); else stop(); },
    setFrozen(v) { frozen = !!v; if (frozen) stop(); else if (visible && !document.hidden) start(); },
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
      face.tex.dispose(); if (shadowTex) shadowTex.dispose(); if (R && R.paper && R.paper.tex) R.paper.tex.dispose(); env.dispose(); renderer.dispose();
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
    av.setReading(visor.dataset.lendo || '');
    av.setPaperCount(parseInt(visor.getAttribute('data-papel-n') || '0', 10) || 0);
    if (!now || now - checkT > 400) {        // visível? (no celular o menu fica fechado)
      checkT = now || 0;
      const v = onScreen();
      if (v !== wasVisible) {
        av.setVisible(v);
        if (v && !greeted) { greeted = true; if (!visor.dataset.lendo) av.wave(); }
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
