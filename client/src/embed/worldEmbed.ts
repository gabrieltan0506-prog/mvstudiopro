/**
 * /embed/world/<slug>：blog 内嵌的可旋转 3D 高斯世界（独立轻量入口，不加载站内 SPA）。
 * 只从白名单清单载入；拖动旋转、滚轮/双指缩放；不提供下载入口，拦截右键。
 */
import { staticWorldEndpoint, type StaticSiteWorld } from "@shared/staticSiteWorlds";
import { embedViewFor, megabytes, progressLabel, readAllWithProgress, resolveEmbedWorld, walkStep } from "@/lib/worldEmbedCore";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $<HTMLDivElement>("stage");
const loading = $<HTMLDivElement>("loading");
const loadingText = $<HTMLDivElement>("loading-text");
const loadingBar = $<HTMLElement>("loading-bar");
const gate = $<HTMLDivElement>("gate");
const gateText = $<HTMLDivElement>("gate-text");
const errorBox = $<HTMLDivElement>("error");
const errorText = $<HTMLDivElement>("error-text");
const retryBtn = $<HTMLButtonElement>("retry-btn");
const hint = $<HTMLDivElement>("hint");

for (const type of ["contextmenu", "dragstart", "selectstart"] as const) {
  document.addEventListener(type, (e) => e.preventDefault());
}

function show(el: HTMLElement | null) {
  for (const box of [loading, gate, errorBox]) box.hidden = box !== el;
}
function fail(message = "3D 场景暂时无法载入，请稍后重试", canRetry = true) {
  errorText.textContent = message;
  retryBtn.hidden = !canRetry;
  show(errorBox);
}

function hasWebGL2() {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
}

let started = false;
async function start(world: StaticSiteWorld) {
  if (started) return;
  started = true;
  show(loading);
  loadingBar.style.width = "0%";
  loadingText.textContent = progressLabel(0, world.bytes);
  let bytes: Uint8Array;
  try {
    const response = await fetch(staticWorldEndpoint(world), { credentials: "omit", cache: "default" });
    bytes = await readAllWithProgress(response, world.bytes, (received, total) => {
      loadingBar.style.width = `${Math.min(100, (received / total) * 100)}%`;
      loadingText.textContent = progressLabel(received, total);
    });
  } catch {
    started = false; fail(); return;
  }
  loadingText.textContent = "正在准备画面…";
  try {
    const [THREE, { OrbitControls }, { SplatMesh, SparkRenderer, SplatFileType }] = await Promise.all([
      import("three"),
      import("three/examples/jsm/controls/OrbitControls.js"),
      import("@sparkjsdev/spark"),
    ]);
    const view = embedViewFor(world);
    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(stage.clientWidth || window.innerWidth, stage.clientHeight || window.innerHeight);
    stage.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1018);
    const spark = new SparkRenderer({ renderer });
    scene.add(spark);
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.05, 500);
    camera.up.set(0, 0, 1);
    camera.position.set(...view.camera);
    const mesh = new SplatMesh({ fileBytes: bytes, fileType: SplatFileType.SPZ });
    mesh.quaternion.fromArray(view.transform.quaternionXYZW);
    mesh.scale.setScalar(view.transform.scale);
    mesh.position.fromArray(view.transform.translationStage);
    scene.add(mesh);
    await mesh.initialized;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...view.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.rotateSpeed = -0.35; // 原地环顾：画面跟着手指走
    controls.minPolarAngle = Math.PI * 0.25;
    controls.maxPolarAngle = Math.PI * 0.75;
    controls.autoRotate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    controls.autoRotateSpeed = 0.5;
    controls.update();

    const coarse = window.matchMedia("(pointer: coarse)").matches;
    hint.textContent = coarse ? "单指拖动环顾 · 双指开合走动" : "拖动环顾 · 滚轮前后走动";
    hint.hidden = false;
    let interacted = false;
    controls.addEventListener("start", () => {
      controls.autoRotate = false;
      if (!interacted) { interacted = true; hint.classList.add("fade"); }
    });

    const walk = (distance: number) => {
      const [x, y, z] = walkStep(camera.position.toArray(), controls.target.toArray(), distance);
      const step = new THREE.Vector3(x, y, z);
      camera.position.add(step);
      controls.target.add(step);
      controls.autoRotate = false;
      if (!interacted) { interacted = true; hint.classList.add("fade"); }
    };
    renderer.domElement.addEventListener("wheel", (e: WheelEvent) => {
      e.preventDefault();
      walk(Math.max(-0.4, Math.min(0.4, -e.deltaY * 0.0025)));
    }, { passive: false });
    let pinch = 0;
    const spread = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    renderer.domElement.addEventListener("touchstart", (e: TouchEvent) => { pinch = e.touches.length === 2 ? spread(e) : 0; }, { passive: true });
    renderer.domElement.addEventListener("touchmove", (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinch) return;
      const now = spread(e);
      walk((now - pinch) * 0.01);
      pinch = now;
    }, { passive: true });

    const resize = () => {
      const w = stage.clientWidth || window.innerWidth;
      const h = stage.clientHeight || window.innerHeight;
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    resize();
    window.addEventListener("resize", resize);

    // 不在可视范围或页面隐藏时停止绘制，省电。
    let visible = true;
    const loop = () => { controls.update(); renderer.render(scene, camera); };
    const sync = () => renderer.setAnimationLoop(visible && !document.hidden ? loop : null);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); sync(); }).observe(stage);
    }
    document.addEventListener("visibilitychange", sync);
    sync();
    show(null);
    stage.style.backgroundImage = "";
  } catch {
    started = false;
    stage.replaceChildren();
    fail("此设备暂时无法显示 3D 场景，请换用电脑或其他浏览器", false);
  }
}

function boot() {
  const world = resolveEmbedWorld(window.location.pathname);
  if (!world) { fail("场景不存在或已下线", false); return; }
  if (world.poster) stage.style.backgroundImage = `url("${world.poster}")`;
  if (!hasWebGL2()) { fail("此设备暂时无法显示 3D 场景，请换用电脑或其他浏览器", false); return; }
  retryBtn.onclick = () => void start(world);
  // 一个场景约 30 MB，一篇文章会放好几个：一律点了才载入，不替读者花流量。
  gateText.textContent = `点击载入可旋转的 3D 场景（约 ${megabytes(world.bytes)}）`;
  $<HTMLButtonElement>("gate-btn").onclick = () => void start(world);
  show(gate);
}

boot();
