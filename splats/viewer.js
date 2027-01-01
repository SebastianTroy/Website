import * as THREE from "./vendor/three/three.module.js";
import { SparkControls, SparkRenderer, SplatMesh } from "./vendor/spark.js";

const params = new URLSearchParams(location.search);
const name = params.get("scene") ?? "room-preview";
const status = document.getElementById("status");
const stats = document.getElementById("stats");
const canvas = document.getElementById("view");
const handheld = matchMedia("(pointer: coarse)").matches;
// Small screens start with the panel folded away.
if (handheld) document.getElementById("panel").open = false;

// Splats are see-through, so slow devices are held up by painting layers, not by the splat count alone.
// When the page is slow it steps down this list: fewer pixels, then less of each splat's faint edge.
// ?quality=0 (best) to 3 holds one step, and ?version=full or light picks the file.
const STEPS = [
  { pixels: 2, spread: Math.sqrt(8) },
  { pixels: 1.5, spread: 2.5 },
  { pixels: 1, spread: 2.5 },
  { pixels: 1, spread: 2 },
];
const SLOW = 40; // Frames per second.
const PATIENCE = 2; // Slow seconds in a row before stepping down.

// With ?report, send results to the local server so a check can run unattended.
const report = (data) => params.has("report") &&
  fetch("report", { method: "POST", body: JSON.stringify(data) });

function fail(error) {
  status.textContent = `The scene could not be shown: ${error.message ?? error}`;
  report({ error: String(error.stack ?? error) });
}
addEventListener("error", (event) => fail(event.error ?? event.message));
addEventListener("unhandledrejection", (event) => fail(event.reason));
addEventListener("securitypolicyviolation", (event) =>
  report({ blocked: event.blockedURI.slice(0, 80), rule: event.effectiveDirective }));

async function start() {
  if (!/^[\w-]+$/.test(name)) throw new Error("unknown scene name");
  const response = await fetch(`scenes/${name}/scene.json`);
  if (!response.ok) throw new Error(`no scene called ${name}`);
  const info = await response.json();
  const light = info.light && (params.get("version") ?? (handheld ? "light" : "full")) === "light";
  const version = light ? info.light : info;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(info.back ?? getComputedStyle(document.body).backgroundColor);
  const spark = new SparkRenderer({ renderer });
  const held = params.has("quality");
  let step = held ? Math.min(Math.max(Number(params.get("quality")) || 0, 0), STEPS.length - 1) : 0;
  spark.maxStdDev = STEPS[step].spread;
  scene.add(spark);
  const camera = new THREE.PerspectiveCamera(70, 1, info.size / 500, info.size * 50);

  const home = () => {
    camera.position.fromArray(info.start);
    camera.up.set(0, 1, 0);
    camera.lookAt(...info.lookAt);
  };
  home();
  document.getElementById("home").addEventListener("click", home);

  const splats = new SplatMesh({
    url: `scenes/${name}/${version.file}`,
    onProgress: (event) => {
      if (event.total) status.textContent = `Loading… ${Math.round(100 * event.loaded / event.total)}%`;
    },
  });
  splats.quaternion.fromArray(info.rotation);
  scene.add(splats);
  await splats.initialized;
  status.textContent = "";

  const controls = new SparkControls({ canvas });
  controls.fpsMovement.moveSpeed = info.size / 5;
  controls.pointerControls.slideSpeed *= info.size / 5;
  controls.pointerControls.scrollSpeed *= info.size / 5;

  if (params.has("mark")) {
    const { startMarking } = await import("./marks.js");
    await startMarking({ canvas, scene, camera, splats, info, folder: `scenes/${name}` });
  }

  const count = splats.packedSplats?.numSplats ?? version.splats;
  let frames = 0;
  let since = performance.now();
  let slow = 0;
  // Browsers stop drawing hidden pages, which is not the device being slow.
  document.addEventListener("visibilitychange", () => { frames = 0; since = performance.now(); slow = 0; });
  renderer.setAnimationLoop(() => {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio, STEPS[step].pixels);
    if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    controls.update(camera);
    renderer.render(scene, camera);
    frames++;
    const now = performance.now();
    if (now - since > 1000) {
      const fps = Math.round(1000 * frames / (now - since));
      stats.textContent = `${fps} fps · ${count.toLocaleString()} splats · ${version.megabytes} MB · quality ${STEPS.length - step}/${STEPS.length}`;
      report({ fps, count, step, panel: document.getElementById("panel").open, size: [canvas.width, canvas.height] });
      slow = fps < SLOW ? slow + 1 : 0;
      if (!held && slow >= PATIENCE && step < STEPS.length - 1) {
        step++;
        spark.maxStdDev = STEPS[step].spread;
        slow = 0;
      }
      frames = 0;
      since = now;
    }
  });
}
start().catch(fail);
