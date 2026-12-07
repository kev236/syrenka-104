// Scroll-gestuurde 3D-scène: de camera draait om de Syrena terwijl je door #scrolly scrollt.
// Laadt Three.js pas na de pagina, rendert alleen als de scène in beeld is.
const MODEL = 'model/syrena.glb';
const stage = document.getElementById('stage');
const scrolly = document.getElementById('scrolly');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Camerastanden per stap: hoek (az), hoogte (el), afstand (d), verschuiving in beeld: ox>0 = auto naar rechts, oy<0 = auto omlaag
const KEYS = [
  { az: 0.72, el: 0.14, d: 1.4,  ox: 0,     oy: -0.22 }, // hero: auto onder de titel
  { az: 0.10, el: 0.10, d: 0.92, ox: 0.16,  oy: 0.04 },  // przód (tekst links)
  { az: 1.57, el: 0.06, d: 1.30, ox: -0.14, oy: 0.08 },  // profil (tekst rechts)
  { az: 2.62, el: 0.20, d: 1.12, ox: 0.12,  oy: 0.06 },  // tył (tekst links)
];
const MOBILE_OY = 0.16; // telefoon: tekst onderin, auto omhoog

async function boot() {
  try { if (!(await fetch(MODEL, { method: 'HEAD' })).ok) return; } catch { return; }
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);
  const small = innerWidth < 700;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x111111, 0.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(3, 6, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.8); rim.position.set(-4, 3, -5); scene.add(rim);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 100);
  const car = (await new GLTFLoader().loadAsync(MODEL)).scene;
  const box = new THREE.Box3().setFromObject(car);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const s = 4 / Math.max(size.x, size.z);
  car.scale.setScalar(s);
  car.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  scene.add(car);

  // Zachte contactschaduw en een lichte gloed op de vloer
  const tex = draw => { const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d')); return new THREE.CanvasTexture(c); };
  const radial = (g, rgba) => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, rgba); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); };
  const L = Math.max(size.x, size.z) * s;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(L * 2.6, L * 2.6), new THREE.MeshBasicMaterial({ map: tex(g => radial(g, 'rgba(255,255,255,.08)')), transparent: true, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.002; scene.add(glow);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex(g => radial(g, 'rgba(0,0,0,.85)')), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.004;
  shadow.scale.set(size.x * s * 1.5, size.z * s * 1.3, 1); scene.add(shadow);

  const target = new THREE.Vector3(0, size.y * s * 0.42, 0);
  const baseDist = L * 1.3;
  let W = 1, H = 1, mobile = false, dirty = true;

  function resize() {
    W = stage.clientWidth; H = stage.clientHeight; mobile = W < 700;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    dirty = true;
  }

  const ease = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const progress = () => { const r = scrolly.getBoundingClientRect(); return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight))); };

  let visible = true, running = false, last = -1;
  const t0 = performance.now();
  function frame(now) {
    if (!visible || document.hidden) { running = false; return; }
    const p = progress() * (KEYS.length - 1);
    const i = Math.min(KEYS.length - 2, Math.floor(p)), f = ease(p - i);
    const a = KEYS[i], b = KEYS[i + 1];
    const idle = reduced ? 0 : Math.sin((now - t0) / 3500) * 0.12 * Math.max(0, 1 - p * 2); // zachte zwaai in de hero
    const az = lerp(a.az, b.az, f) + idle, el = lerp(a.el, b.el, f);
    const d = lerp(a.d, b.d, f) * baseDist * Math.max(1, (mobile ? 1.45 : 1.75) / camera.aspect);
    camera.position.set(Math.sin(az) * Math.cos(el) * d, target.y + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
    camera.lookAt(target);
    const ox = mobile ? 0 : lerp(a.ox, b.ox, f);
    const oy = mobile ? (i === 0 ? lerp(a.oy * 0.7, MOBILE_OY, f) : MOBILE_OY) : lerp(a.oy, b.oy, f);
    camera.setViewOffset(W, H, -ox * W, oy * H, W, H);
    if (dirty || p !== last || idle) { renderer.render(scene, camera); dirty = false; last = p; }
    requestAnimationFrame(frame);
  }
  const start = () => { if (!running) { running = true; requestAnimationFrame(frame); } };

  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }, { rootMargin: '100px' }).observe(scrolly);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });
  resize();
  start();
  requestAnimationFrame(() => stage.classList.add('ready'));
}

const go = () => ('requestIdleCallback' in window ? requestIdleCallback(boot, { timeout: 1500 }) : setTimeout(boot, 200));
if (document.readyState === 'complete') go(); else addEventListener('load', go);
