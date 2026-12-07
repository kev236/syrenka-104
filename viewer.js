// Lichte 3D-viewer voor het Syrena-model.
// - Laadt Three.js pas als model/syrena.glb echt bestaat; anders blijft de foto staan.
// - Rendert alleen als er iets beweegt én de viewer in beeld is (geen haperende pagina).
const MODEL = 'model/syrena.glb';
const stage = document.getElementById('stage');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

async function boot() {
  try {
    const head = await fetch(MODEL, { method: 'HEAD' });
    if (!head.ok) return; // nog geen model: foto blijft staan
  } catch { return; }

  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');

  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Model 3D Syreny, który można obracać');
  stage.prepend(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x1a2420, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(3, 6, 4); scene.add(sun);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.enableZoom = false;            // scrollen blijft scrollen
  controls.minPolarAngle = 0.6;
  controls.maxPolarAngle = Math.PI / 2 - 0.05;
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0.8;

  const gltf = await new GLTFLoader().loadAsync(MODEL);
  const car = gltf.scene;
  // Model netjes centreren, op de grond zetten en schalen naar ~4 m lengte
  const box = new THREE.Box3().setFromObject(car);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const s = 4 / Math.max(size.x, size.z);
  car.scale.setScalar(s);
  car.position.set(-center.x * s, -box.min.y * s, -center.z * s);
  scene.add(car);

  // Zachte schaduw onder de auto
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,.7)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.005;
  shadow.scale.set(size.x * s * 1.6, size.z * s * 1.4, 1);
  scene.add(shadow);

  const target = new THREE.Vector3(0, size.y * s * 0.42, 0);
  controls.target.copy(target);
  camera.position.set(3.2, 1.3, 3.9);
  const baseDist = camera.position.distanceTo(target);

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = 30;
    camera.updateProjectionMatrix();
    // Smallere beelden (telefoon): camera verder weg zodat de hele auto in beeld blijft
    const dist = baseDist * Math.max(1, 1.65 / (w / h));
    camera.position.sub(controls.target).setLength(dist).add(controls.target);
    needs = true;
  }

  let visible = true, needs = true, running = false;
  const loop = () => {
    if (!visible || document.hidden) { running = false; return; }
    const moved = controls.update();
    if (moved || needs || controls.autoRotate) { renderer.render(scene, camera); needs = false; }
    requestAnimationFrame(loop);
  };
  const start = () => { if (!running) { running = true; requestAnimationFrame(loop); } };

  controls.addEventListener('start', () => { controls.autoRotate = false; });
  controls.addEventListener('change', () => { needs = true; start(); });
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }).observe(stage);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });

  resize();
  renderer.render(scene, camera);
  stage.classList.add('is-3d');
  start();
}

// Pas starten als de pagina zelf klaar is, zodat tekst en foto's eerst verschijnen.
const go = () => ('requestIdleCallback' in window ? requestIdleCallback(boot, { timeout: 2000 }) : setTimeout(boot, 300));
if (document.readyState === 'complete') go(); else addEventListener('load', go);
