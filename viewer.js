// Scroll-gestuurde 3D-scène: de camera draait om de Syrena terwijl je door #scrolly scrollt.
// Laadt Three.js pas na de pagina, rendert alleen als de scène in beeld is.
// Desktop krijgt de volledige scan (444k driehoeken, 4K-texturen); telefoon het lichtere model
const PHONE0 = innerWidth < 700 || matchMedia('(pointer: coarse)').matches;
const MODEL = PHONE0 ? 'model/syrena.glb' : 'model/syrena-hd.glb';
const stage = document.getElementById('stage');
const scrolly = document.getElementById('scrolly');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Camerastanden per stap: hoek (az), hoogte (el), afstand (d), verschuiving in beeld: ox>0 = auto naar rechts, oy<0 = auto omlaag
const KEYS = [
  { az: 0.72, el: 0.13, d: 1.68, ox: 0,     oy: -0.21 }, // hero: auto onder de titel, met ruimte boven het dak
  { az: 0.10, el: 0.10, d: 0.92, ox: 0.16,  oy: 0.04 },  // przód (tekst links)
  { az: 1.57, el: 0.06, d: 1.55, ox: -0.10, oy: 0.08 },  // profil (tekst rechts)
  { az: 2.62, el: 0.20, d: 1.12, ox: 0.12,  oy: 0.06 },  // tył (tekst links)
];
const MOBILE_OY = -0.16; // telefoon: tekst bovenin, auto omlaag

async function boot() {
  const loader = document.getElementById('loader'), bar = document.getElementById('loadbar');
  const fail = () => loader && loader.classList.add('gone');
  try { if (!(await fetch(MODEL, { method: 'HEAD' })).ok) return fail(); } catch { return fail(); }
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);
  const small = innerWidth < 700;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: small || matchMedia('(pointer: coarse)').matches || devicePixelRatio < 1.25, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xfff0d8, 0x1a140c, 0.55));
  const key = new THREE.DirectionalLight(0xfff1dc, 1.6); key.position.set(3, 6, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffc9a0, 0.8); rim.position.set(-4, 3, -5); scene.add(rim);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 100);
  let gltf;
  try { gltf = await new GLTFLoader().loadAsync(MODEL, e => { if (e.total && bar) bar.style.width = Math.max(8, Math.round(e.loaded / e.total * 100)) + '%'; }); }
  catch { return fail(); }
  const car = gltf.scene;
  // Kwaliteit: scherpe texturen onder een schuine hoek, en een blanke laklaag (clearcoat) alleen op de carrosserie
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const lak = await new THREE.TextureLoader().loadAsync('model/lak.webp').catch(() => null);
  if (lak) { lak.flipY = false; lak.colorSpace = THREE.NoColorSpace; lak.anisotropy = aniso; }
  car.traverse(o => {
    if (!o.isMesh) return;
    const m = o.material;
    ['map', 'normalMap', 'roughnessMap', 'metalnessMap'].forEach(k => { if (m[k]) m[k].anisotropy = aniso; });
    if (m.transparent) { m.envMapIntensity = 1.4; return; } // ruiten: iets meer spiegeling
    const p = new THREE.MeshPhysicalMaterial({
      map: m.map, normalMap: m.normalMap, normalScale: m.normalScale, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap,
      roughness: m.roughness, metalness: m.metalness, side: THREE.DoubleSide,
      clearcoat: lak ? 1 : 0, clearcoatMap: lak, clearcoatRoughness: 0.07
    });
    o.material = p; m.dispose();
  });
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
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(L * 2.6, L * 2.6), new THREE.MeshBasicMaterial({ map: tex(g => radial(g, 'rgba(255,222,170,.10)')), transparent: true, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.002; scene.add(glow);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex(g => radial(g, 'rgba(0,0,0,.85)')), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.004;
  shadow.scale.set(size.x * s * 1.5, size.z * s * 1.3, 1); scene.add(shadow);

  const target = new THREE.Vector3(0, size.y * s * 0.42, 0);
  const baseDist = L * 1.3;
  let W = 1, H = 1, mobile = false, top = 0, span = 1;

  // Resolutie: zo scherp als het scherm aankan (tot 2x). Tijdens het scrollen zakt hij alleen als het toestel
  // het niet bijhoudt, en zodra je stilstaat wordt er één haarscherp beeld getekend.
  // Telefoon: adaptief (loopt goed). Desktop: één vaste resolutie, zonder wisselen tussen scrollen en stilstand.
  const PHONE = innerWidth < 700 || matchMedia('(pointer: coarse)').matches;
  const MAX_PX = (PHONE ? 2.6 : 2.0) * 1e6, MAX_DPR = PHONE ? 2 : 1.25;
  let quality = 1, sharp = true, deskQ = 1, deskSlow = 0, deskChecked = 0;
  function applySize(full) {
    const pr = Math.min(devicePixelRatio, MAX_DPR, Math.sqrt(MAX_PX / (W * H))) * (PHONE ? (full ? 1 : quality) : deskQ);
    const want = Math.max(0.5, pr);
    if (Math.abs(renderer.getPixelRatio() - want) > 0.01 || full === 'force') { renderer.setPixelRatio(want); renderer.setSize(W, H, false); }
    sharp = !!full || quality >= 1 || !PHONE;
  }
  // Hero: de auto precies passend maken in de vrije ruimte onder de knoppen en boven de scrollknop
  const worldBox = new THREE.Box3().setFromObject(car);
  const corners = [];
  for (const x of [worldBox.min.x, worldBox.max.x]) for (const y of [worldBox.min.y, worldBox.max.y]) for (const z of [worldBox.min.z, worldBox.max.z]) corners.push(new THREE.Vector3(x, y, z));
  function project(az, el, d) {
    camera.position.set(Math.sin(az) * Math.cos(el) * d, target.y + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
    camera.lookAt(target); camera.clearViewOffset(); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    let t = Infinity, bt = -Infinity, l = Infinity, r = -Infinity;
    for (const c of corners) { const p = c.clone().project(camera); const y = (1 - p.y) / 2 * H, x = (p.x + 1) / 2 * W; t = Math.min(t, y); bt = Math.max(bt, y); l = Math.min(l, x); r = Math.max(r, x); }
    return { top: t, bot: bt, h: bt - t, w: r - l };
  }
  function fitHero() {
    const act = document.querySelector('.hero-act'), btn = document.getElementById('next');
    if (!act) return;
    const a0 = act.getBoundingClientRect().bottom - scrolly.getBoundingClientRect().top;
    const b0 = btn ? btn.offsetTop - 16 : H - 100;
    const bandTop = a0 + (mobile ? 24 : 28);
    // Weinig ruimte (laag scherm)? Dan mag de auto onderaan achter de scrollknop doorlopen
    let bandBot = b0;
    if (bandBot - bandTop < H * 0.4) bandBot = Math.min(H - 8, bandTop + H * 0.4);
    const K = KEYS[0], fit = Math.max(1, (mobile ? 1.45 : 1.75) / camera.aspect), D0 = baseDist * fit;
    const m0 = project(K.az, K.el, D0);
    // De bounding box is ruimer dan de auto zelf: met 1,12 vult de auto de vrije band goed
    const wantH = Math.min((bandBot - bandTop) * 1.12, W * 0.78 * (m0.h / m0.w));
    const D = D0 * (m0.h / wantH);
    const m = project(K.az, K.el, D);
    K.d = D / (baseDist * fit);
    K.oy = -(((bandTop + bandBot) / 2) - (m.top + m.bot) / 2) / H;
  }

  function resize() {
    W = stage.clientWidth; H = stage.clientHeight; mobile = W < 700;
    top = scrolly.getBoundingClientRect().top + scrollY;
    span = Math.max(1, (KEYS.length - 1) * H); // alleen de 4 stappen tellen; de uitloop daarna niet
    camera.aspect = W / H;
    applySize('force');
    fitHero();
    need = true;
  }

  const ease = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  const targetP = () => Math.min(1, Math.max(0, (scrollY - top) / span));

  // Camera volgt de scroll met demping: vloeiend, ook bij een haperend scrollwiel
  let cur = targetP(), need = true, visible = true, running = false, prev = performance.now(), slow = 0, fast = 0, frames = 0;
  function place(p) {
    const q = p * (KEYS.length - 1);
    const i = Math.max(0, Math.min(KEYS.length - 2, Math.floor(q)));
    // Rustmoment: rond elke stap (waar de tekst staat) blijft de camera even stil
    // Desktop: de scrollovergang is al vloeiend versneld/vertraagd, dus hier een lineaire draai met een kort rustmoment
    // (geen dubbele versnelling = geen snelle zwiep halverwege). Telefoon: zoals het was.
    const HOLD = PHONE ? 0.2 : 0.05, raw = Math.min(1, Math.max(0, q - i));
    const lin = Math.min(1, Math.max(0, (raw - HOLD) / (1 - 2 * HOLD)));
    const f = PHONE ? ease(lin) : lin;
    const a = KEYS[i], b = KEYS[i + 1];
    const az = lerp(a.az, b.az, f), el = lerp(a.el, b.el, f);
    const d = lerp(a.d, b.d, f) * baseDist * Math.max(1, (mobile ? 1.45 : 1.75) / camera.aspect);
    camera.position.set(Math.sin(az) * Math.cos(el) * d, target.y + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
    camera.lookAt(target);
    const ox = mobile ? 0 : lerp(a.ox, b.ox, f);
    const oy = mobile ? (i === 0 ? lerp(a.oy, MOBILE_OY, f) : MOBILE_OY) : lerp(a.oy, b.oy, f);
    camera.setViewOffset(W, H, -ox * W, oy * H, W, H);
  }
  function frame(now) {
    if (!visible || document.hidden) { running = false; return; }
    const dt = Math.max(0, now - prev); prev = Math.max(prev, now);
    const goal = targetP(), diff = goal - cur;
    if (Math.abs(diff) > 0.0004 || need) {
      cur = reduced ? goal : Math.min(1, Math.max(0, cur + diff * Math.min(1, Math.max(0.08, dt / (PHONE ? 90 : 45)))));
      // Tijdens beweging: resolutie omlaag als frames te traag zijn, weer omhoog als het ruim lukt
      frames++;
      // Desktop: eerste ~240 bewegende frames meten; loopt het niet soepel, dan één keer omlaag (en daar blijven)
      if (!PHONE && frames > 20 && deskChecked < 240 && dt < 200) {
        deskChecked++;
        if (dt > 20) deskSlow++;
        if (deskSlow > 25 && deskQ > 0.7) { deskQ = deskQ > 0.85 ? 0.8 : 0.7; deskSlow = 0; applySize(true); }
      }
      if (PHONE && frames > 30 && dt < 200) {
        if (dt > 24) { fast = 0; if (++slow > 6 && quality > 0.5) { quality = Math.max(0.5, quality - 0.15); slow = 0; } }
        else if (dt < 18) { slow = 0; if (++fast > 45 && quality < 1) { quality = Math.min(1, quality + 0.1); fast = 0; } }
      }
      applySize(false);
      place(cur);
      renderer.render(scene, camera);
      need = false;
      requestAnimationFrame(frame);
    } else {
      // Stilstand: één beeld op volle scherpte, daarna geen frames meer tot er weer gescrold wordt
      if (!sharp) { applySize(true); place(cur); renderer.render(scene, camera); }
      running = false;
    }
  }
  const start = () => { if (!running && visible) { running = true; prev = performance.now(); requestAnimationFrame(frame); } };

  addEventListener('scroll', start, { passive: true });
  new ResizeObserver(() => { resize(); need = true; start(); }).observe(stage);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { need = true; start(); } }, { rootMargin: '100px' }).observe(scrolly);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { need = true; start(); } });
  resize();
  if (document.fonts) document.fonts.ready.then(() => { resize(); need = true; start(); });
  place(cur);
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  start();
  requestAnimationFrame(() => stage.classList.add('ready'));
}

const go = () => setTimeout(boot, 50);
if (document.readyState === 'complete') go(); else addEventListener('load', go);
