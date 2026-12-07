// Syrena 104 — procedureel 3D-model, nagebouwd op basis van foto's van de echte auto.
// Voorkant van de auto wijst naar +z, linkerkant (bestuurderskant) is +x.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const canvas = document.querySelector('#car3d');
const stage = document.querySelector('#stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
camera.position.set(6.6, 2.4, 8.0);
camera.lookAt(0, 0.68, 0);

scene.add(new THREE.HemisphereLight(0xfff6e6, 0x1a2420, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(4, 8, 5); scene.add(sun);
const rim = new THREE.DirectionalLight(0xff8a8f, 0.9); rim.position.set(-5, 3, -5); scene.add(rim);

// ---------- Materialen (kleuren van de foto's) ----------
const paint = new THREE.MeshPhysicalMaterial({ color: 0xe8e4d8, metalness: 0.05, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 });
const glass = new THREE.MeshPhysicalMaterial({ color: 0x18232a, metalness: 0.3, roughness: 0.02, transparent: true, opacity: 0.82, side: THREE.DoubleSide });
const rubber = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x0b0d0c, roughness: 0.8 });
const seatMat = new THREE.MeshStandardMaterial({ color: 0x7c2226, roughness: 0.85 });
const lens = new THREE.MeshPhysicalMaterial({ color: 0xf4f6f2, metalness: 0.2, roughness: 0.05, clearcoat: 1 });
const amber = new THREE.MeshStandardMaterial({ color: 0xff8a1c, emissive: 0x7a3300, roughness: 0.25 });
const red = new THREE.MeshStandardMaterial({ color: 0xc0121c, emissive: 0x4a0004, roughness: 0.25 });

const car = new THREE.Group(); scene.add(car);
const add = (geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], parent = car) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); parent.add(m); return m;
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

// ---------- Carrosserie: pontonvorm als loft van doorsneden ----------
const L = 2.0, N = 3.2;
const WHEELS = [{ z: 1.28 }, { z: -1.25 }];
const WHEEL_Y = 0.36, ARCH_R = 0.45;

function halfW(z) {
  const t = Math.min(1, Math.abs(z) / L);
  return 0.79 * Math.pow(Math.max(0, 1 - Math.pow(t, z > 0 ? 5 : 6)), 0.25);
}
function bottom(z) {
  let b = 0.30 + 0.13 * smooth(1.55, 2.0, Math.abs(z));
  for (const w of WHEELS) {
    const d = z - w.z;
    if (Math.abs(d) < ARCH_R) b = Math.max(b, WHEEL_Y + Math.sqrt(ARCH_R * ARCH_R - d * d));
  }
  return b;
}
function top(z) {
  if (z > 0.55) return 0.96 - 0.13 * Math.pow((z - 0.55) / 1.45, 2);
  if (z < -1.3) return 0.96 - 0.15 * Math.pow((-1.3 - z) / 0.7, 2);
  return 0.96;
}
const hoodDip = z => 0.05 * smooth(0.5, 1.7, z);
function sec(z) { const t = top(z), b = bottom(z); return { w: halfW(z), yc: (t + b) / 2, hh: Math.max(0.001, (t - b) / 2) }; }
function xAt(y, z) {
  const s = sec(z), t = Math.abs(y - s.yc) / s.hh;
  return t >= 1 ? 0 : s.w * Math.pow(1 - Math.pow(t, N), 1 / N);
}
function inside(x, y, z) { const s = sec(z); return s.w > 0.001 && Math.pow(Math.abs(x) / s.w, N) + Math.pow(Math.abs(y - s.yc) / s.hh, N) <= 1; }
function zFront(x, y) { for (let z = L; z > 0; z -= 0.003) if (inside(x, y, z)) return z; return 1.6; }
function zRear(x, y) { for (let z = -L; z < 0; z += 0.003) if (inside(x, y, z)) return z; return -1.6; }

// Generieke loft: stations langs z, elk met een ring punten; optioneel per vlak een materiaalgroep.
function loft(zs, ringFn, closed, classify) {
  const pos = [], ringLen = ringFn(zs[0]).length;
  for (const z of zs) for (const [x, y] of ringFn(z)) pos.push(x, y, z);
  const groups = [[], []];
  const segs = closed ? ringLen : ringLen - 1;
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < segs; j++) {
    const j2 = (j + 1) % ringLen;
    const a = i * ringLen + j, b = i * ringLen + j2, c = (i + 1) * ringLen + j, d = (i + 1) * ringLen + j2;
    let g = 0;
    if (classify) {
      const cx = (pos[a * 3] + pos[d * 3]) / 2, cy = (pos[a * 3 + 1] + pos[d * 3 + 1]) / 2, cz = (zs[i] + zs[i + 1]) / 2;
      g = classify(cx, cy, cz);
    }
    groups[g].push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex([...groups[0], ...groups[1]]);
  geo.addGroup(0, groups[0].length, 0);
  geo.addGroup(groups[0].length, groups[1].length, 1);
  geo.computeVertexNormals();
  return geo;
}
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

// Onderste carrosserie
const bodyZs = range(-L, L, 140);
const bodyGeo = loft(bodyZs, z => {
  const s = sec(z), pts = [];
  for (let j = 0; j < 64; j++) {
    const th = (j / 64) * Math.PI * 2, c = Math.cos(th), si = Math.sin(th);
    const x = s.w * sp(c, 2 / N);
    let y = s.yc + s.hh * sp(si, 2 / N);
    if (si > 0 && s.w > 0.01) y -= hoodDip(z) * (1 - Math.pow(x / s.w, 2)) * Math.pow(si, 0.5);
    pts.push([x, y]);
  }
  return pts;
}, true);
add(bodyGeo, [paint, paint]);

// Donkere binnenkant zodat je niet door de wielkasten heen kijkt
add(new THREE.BoxGeometry(1.25, 0.48, 3.3), darkMat, [0, 0.56, 0]);

// ---------- Cabine met ramen (één loft, glas en lak als twee groepen) ----------
const gZ0 = 0.64, gZ1 = -1.52;
function gTop(z) {
  const yb = top(z) - 0.02;
  if (z > 0.12) { const f = Math.min(1, (gZ0 - z) / (gZ0 - 0.12)); return yb + (1.44 - yb) * Math.pow(Math.sin(f * Math.PI / 2), 0.85); }
  if (z > -0.55) return 1.45 - 0.02 * Math.pow((z + 0.2) / 0.4, 2);
  const f = Math.min(1, (z - gZ1) / (-0.55 - gZ1)); return yb + (1.43 - yb) * Math.pow(Math.sin(f * Math.PI / 2), 0.9);
}
const gW = z => Math.min(halfW(z) * 0.93, 0.72);
const cabinGeo = loft(range(gZ0, gZ1, 110), z => {
  const yb = top(z) - 0.02, yt = Math.max(yb + 0.001, gTop(z)), wb = gW(z), pts = [];
  for (let j = 0; j <= 40; j++) {
    const th = (j / 40) * Math.PI, c = Math.cos(th), si = Math.sin(th);
    const v = Math.pow(si, 2 / 6);
    const y = yb + (yt - yb) * v;
    const wl = wb * (1 - 0.12 * v);
    pts.push([wl * sp(c, 2 / 6), y]);
  }
  return pts;
}, false, (x, y, z) => {
  const ax = Math.abs(x);
  if (y > 1.31 || y < 1.03) return 0;               // dak en onderrand: lak
  if (z > 0.13) return ax < 0.53 ? 1 : 0;            // voorruit, A-stijlen
  if (z < -0.62) {
    if (ax < 0.47) return 1;                         // achterruit
    return (z > -1.06 && y < 1.29) ? 1 : 0;          // achterste zijruit, C-stijl
  }
  if (z < -0.24 && z > -0.33) return 0;              // B-stijl
  return ax > 0.3 ? 1 : 0;                           // portierramen
});
add(cabinGeo, [paint, glass]);

// Interieur: rode banken, dashboard, stuur (linksgestuurd)
add(new THREE.BoxGeometry(1.15, 0.3, 0.12), seatMat, [0, 1.08, -0.28], [-0.2, 0, 0]);
add(new THREE.BoxGeometry(1.15, 0.12, 0.42), seatMat, [0, 0.96, -0.05]);
add(new THREE.BoxGeometry(1.1, 0.28, 0.12), seatMat, [0, 1.08, -0.98], [-0.25, 0, 0]);
add(new THREE.BoxGeometry(1.2, 0.1, 0.22), darkMat, [0, 0.95, 0.45]);
add(new THREE.TorusGeometry(0.16, 0.012, 8, 40), rubber, [0.3, 1.13, 0.3], [-0.55, 0, 0]);

// ---------- Voorkant ----------
for (const s of [-1, 1]) {
  // Ronde koplampen in de spatborden met chromen ring
  const hx = s * 0.56, hy = 0.79, hz = zFront(hx, hy);
  const head = new THREE.Group(); head.position.set(hx, hy, hz - 0.015); head.rotation.set(-0.08, s * 0.22, 0); car.add(head);
  add(new THREE.SphereGeometry(0.13, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), lens, [0, 0, 0], [Math.PI / 2, 0, 0], head).scale.set(1, 0.45, 1);
  add(new THREE.TorusGeometry(0.135, 0.022, 12, 40), chrome, [0, 0, 0.01], [0, 0, 0], head);
  // Ronde oranje knipperlichten eronder
  const ix = s * 0.55, iy = 0.56, iz = zFront(ix, iy);
  const ind = new THREE.Group(); ind.position.set(ix, iy, iz - 0.01); ind.rotation.y = s * 0.15; car.add(ind);
  add(new THREE.SphereGeometry(0.065, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), amber, [0, 0, 0], [Math.PI / 2, 0, 0], ind).scale.set(1, 0.5, 1);
  add(new THREE.TorusGeometry(0.068, 0.012, 8, 28), chrome, [0, 0, 0.005], [0, 0, 0], ind);
}
// Grille: donker gaas in een zwarte omlijsting
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const grilleTex = canvasTex(512, 200, (g, w, h) => {
  g.fillStyle = '#0d0f10'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#6f777c'; g.lineWidth = 2;
  for (let x = 0; x < w; x += 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y < h; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
});
const gz = zFront(0, 0.6);
add(new THREE.BoxGeometry(0.64, 0.27, 0.06), darkMat, [0, 0.6, gz + 0.028]);
add(new THREE.PlaneGeometry(0.58, 0.22), new THREE.MeshStandardMaterial({ map: grilleTex, roughness: 0.6, metalness: 0.3 }), [0, 0.6, gz - 0.005]);
// Embleem op de motorkap
add(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 24), chrome, [0, top(1.8) - hoodDip(1.8) - 0.005, 1.8], [0.9, 0, 0]);

// ---------- Bumpers en sierlijsten (chroom) ----------
function bumper(front) {
  const pts = [];
  for (let i = 0; i <= 30; i++) {
    const x = -0.84 + 1.68 * i / 30, ax = Math.abs(x);
    const zs = front ? zFront(Math.min(ax, 0.7), 0.45) + 0.05 : zRear(Math.min(ax, 0.7), 0.45) - 0.05;
    const wrap = Math.pow(Math.max(0, ax - 0.62) / 0.22, 2) * 0.22;
    pts.push(new THREE.Vector3(x, 0, front ? zs - wrap : zs + wrap));
  }
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.04, 12, false);
  geo.scale(1, 1.7, 1);
  add(geo, chrome, [0, 0.44, 0]);
}
bumper(true); bumper(false);

function trim(side) {
  const pts = [];
  const prof = z => z > 0.5 ? 0.74 + 0.08 * (z - 0.5) / 1.35 : z > -0.72 ? 0.735 - 0.005 * (0.5 - z) / 1.22 : 0.84 - 0.04 * (-0.72 - z) / 1.18;
  for (let z = 1.82; z >= -0.7; z -= 0.05) pts.push(new THREE.Vector3(side * (xAt(prof(z), z) + 0.006), prof(z), z));
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.011, 6, false), chrome);
  const pts2 = [];
  for (let z = -0.62; z >= -1.88; z -= 0.05) {
    const y = z > -0.76 ? 0.735 + (0.84 - 0.735) * (-0.62 - z) / 0.14 : prof(z);
    pts2.push(new THREE.Vector3(side * (xAt(y, z) + 0.006), y, z));
  }
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 60, 0.011, 6, false), chrome);
  // Dorpellijst en deurgreep
  const sill = [];
  for (let z = 0.85; z >= -0.8; z -= 0.05) sill.push(new THREE.Vector3(side * (xAt(0.37, z) + 0.004), 0.37, z));
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sill), 40, 0.012, 6, false), chrome);
  add(new THREE.CapsuleGeometry(0.014, 0.1, 4, 8), chrome, [side * (xAt(0.88, 0.1) + 0.015), 0.88, 0.1], [Math.PI / 2, 0, 0]);
}
trim(1); trim(-1);

// Spiegel op het bestuurdersportier
add(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 8), chrome, [0.79, 1.06, 0.38], [0, 0, -0.9]);
const mirror = add(new THREE.SphereGeometry(0.06, 20, 12), darkMat, [0.85, 1.1, 0.38]); mirror.scale.set(0.35, 0.8, 1.15);

// ---------- Achterkant ----------
for (const s of [-1, 1]) {
  const tx = s * 0.66, tz = zRear(tx * 0.97, 0.74);
  const tl = new THREE.Group(); tl.position.set(tx, 0, tz - 0.01); tl.rotation.y = s * -0.25; car.add(tl);
  add(new THREE.BoxGeometry(0.09, 0.12, 0.04), amber, [0, 0.82, 0], [0, 0, 0], tl);
  add(new THREE.BoxGeometry(0.09, 0.13, 0.04), red, [0, 0.69, 0], [0, 0, 0], tl);
  add(new THREE.BoxGeometry(0.11, 0.28, 0.03), chrome, [0, 0.755, 0.012], [0, 0, 0], tl);
  add(new THREE.SphereGeometry(0.03, 12, 8), red, [0, 0.55, 0], [0, 0, 0], tl);
}
// Tankdop op het achterdek (rechterkant)
add(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 20), chrome, [-0.42, top(-1.15) + 0.01, -1.15], [0, 0, -0.35]);

// Kentekenplaten (algemeen, niet het echte kenteken)
const plateTex = canvasTex(512, 128, (g, w, h) => {
  g.fillStyle = '#0c0c0c'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d8d8d8'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = '#f1f1f1'; g.font = 'bold 74px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('SYRENA 104', w / 2, h / 2 + 4);
});
const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5 });
add(new THREE.PlaneGeometry(0.44, 0.11), plateMat, [0, 0.36, zFront(0, 0.45) + 0.1]);
add(new THREE.PlaneGeometry(0.44, 0.11), plateMat, [0, 0.62, zRear(0, 0.62) - 0.012], [0, Math.PI, 0]);

// ---------- Wielen: witte velgen met chromen naafdop ----------
for (const w of WHEELS) for (const s of [-1, 1]) {
  const g = new THREE.Group(); g.position.set(s * 0.64, WHEEL_Y, w.z); car.add(g);
  add(new THREE.TorusGeometry(0.27, 0.09, 16, 48), rubber, [0, 0, 0], [0, Math.PI / 2, 0], g);
  add(new THREE.CylinderGeometry(0.27, 0.27, 0.15, 40), paint, [0, 0, 0], [0, 0, Math.PI / 2], g);
  const cap = add(new THREE.SphereGeometry(0.13, 28, 16), chrome, [s * 0.075, 0, 0], [0, 0, 0], g); cap.scale.set(0.35, 1, 1);
}

// ---------- Vloer en zachte schaduw ----------
const shadowTex = canvasTex(256, 256, (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  r.addColorStop(0, 'rgba(0,0,0,0.75)'); r.addColorStop(0.55, 'rgba(0,0,0,0.35)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
});
add(new THREE.CircleGeometry(3.0, 64), new THREE.MeshBasicMaterial({ color: 0x0a1412, transparent: true, opacity: 0.45 }), [0, 0.005, 0], [-Math.PI / 2, 0, 0], scene);
const shadow = add(new THREE.PlaneGeometry(2.2, 4.8), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }), [0, 0.012, 0], [-Math.PI / 2, 0, 0], car);

// ---------- Weergave en interactie ----------
function resize() { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
const ro = new ResizeObserver(resize); ro.observe(stage); resize();

let dragging = false, lastX = 0, targetY = -0.55;
stage.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; stage.setPointerCapture(e.pointerId); });
stage.addEventListener('pointerup', () => dragging = false);
stage.addEventListener('pointercancel', () => dragging = false);
stage.addEventListener('pointermove', e => { if (!dragging) return; targetY += (e.clientX - lastX) * 0.009; lastX = e.clientX; });
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
car.rotation.y = targetY;
(function animate() {
  requestAnimationFrame(animate);
  if (!dragging && !still) targetY += 0.0018;
  car.rotation.y += (targetY - car.rotation.y) * 0.06;
  renderer.render(scene, camera);
})();
window.__carReady = true;
