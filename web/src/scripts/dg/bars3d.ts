/**
 * WebGL bars for the balancer arena (spec §3.4 "bars"): backends across,
 * recent ticks receding in depth, bar height = long requests in flight. Depth
 * encodes a real dimension (time), so the reader sees the imbalance build.
 * Loaded only when the reader presses 3D; follows the arena's `dg:frame`.
 */
import * as THREE from "three";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { BACKENDS, simulate, type Algorithm, type ArenaFrame } from "../../diagrams/sim/arena";
import { clampLabels, tokenColor } from "./util";

const DEPTH = 20; // ticks of history shown
const UNIT = 0.12; // height per in-flight long request

export function mount(fig: HTMLElement, host: HTMLElement): void {
  const css = (name: string) => tokenColor(getComputedStyle(fig).getPropertyValue(name).trim()).color;
  const stage = document.createElement("div");
  stage.className = "dg-3d-stage";
  host.prepend(stage);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const W = () => stage.clientWidth;
  const H = () => stage.clientHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(W(), H());
  stage.appendChild(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.setSize(W(), H());
  labels.domElement.className = "dg-3d-labels";
  stage.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, W() / H(), 0.1, 100);
  // Aim at the middle of the lanes; back the camera off on narrow (phone) stages.
  const TARGET = new THREE.Vector3(0, 0.3, -1.9);
  const OFFSET = new THREE.Vector3(1.7, 2.7, 6.1);
  const home = () => {
    const aspect = W() > 0 && H() > 0 ? W() / H() : 1.3;
    return TARGET.clone().add(OFFSET.clone().multiplyScalar(Math.min(1.45, Math.max(1, 1.3 / aspect))));
  };
  camera.position.copy(home());
  const controls = new OrbitControls(camera, labels.domElement);
  Object.assign(controls, { enablePan: false, enableZoom: false, enableDamping: true, rotateSpeed: 0.55, minPolarAngle: 0.3, maxPolarAngle: 1.45 });
  controls.target.copy(TARGET);
  // Until the reader drags, keep the framing fitted to the stage (it may be 0 x 0 at mount).
  let dragged = false;
  controls.addEventListener("start", () => (dragged = true));

  const nowMat = new THREE.MeshBasicMaterial({ color: css("--color-primary") });
  const pastMat = new THREE.MeshBasicMaterial({ color: css("--color-text-faint"), transparent: true, opacity: 0.55 });
  const floorMat = new THREE.LineBasicMaterial({ color: css("--color-text-faint"), transparent: true, opacity: 0.35 });
  const box = new THREE.BoxGeometry(0.42, 1, 0.16);
  const bars: THREE.Mesh[][] = BACKENDS.map(() => []);
  // Count of long requests in flight now, floating over each backend's front bar.
  const counts: { obj: CSS2DObject; el: HTMLSpanElement }[] = [];
  const glEls: HTMLElement[] = [];
  const xOf = (b: number) => (b - (BACKENDS.length - 1) / 2) * 0.75;
  const zOf = (k: number) => -k * 0.22; // k = 0 is the current tick, nearest the reader
  BACKENDS.forEach((name, b) => {
    for (let k = 0; k < DEPTH; k++) {
      const m = new THREE.Mesh(box, k === 0 ? nowMat : pastMat);
      m.position.set(xOf(b), 0, zOf(k));
      m.visible = false;
      scene.add(m);
      bars[b].push(m);
    }
    const div = document.createElement("div");
    div.className = "dg-gl";
    const nm = document.createElement("span");
    nm.className = "dg-gl-nm";
    nm.textContent = name;
    div.append(nm);
    glEls.push(div);
    const label = new CSS2DObject(div);
    label.position.set(xOf(b), -0.18, 0.3);
    scene.add(label);
    const cdiv = document.createElement("div");
    cdiv.className = "dg-gl dg-gl-axis";
    const ct = document.createElement("span");
    ct.className = "dg-gl-ct";
    cdiv.append(ct);
    glEls.push(cdiv);
    const cobj = new CSS2DObject(cdiv);
    scene.add(cobj);
    counts.push({ obj: cobj, el: ct });
  });
  // Floor: one line per backend lane, running back in time.
  const pts: THREE.Vector3[] = [];
  for (let b = 0; b < BACKENDS.length; b++) pts.push(new THREE.Vector3(xOf(b), 0, 0.2), new THREE.Vector3(xOf(b), 0, zOf(DEPTH)));
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), floorMat));
  const axis = document.createElement("div");
  axis.className = "dg-gl dg-gl-axis";
  const ax = document.createElement("span");
  ax.className = "dg-gl-eb";
  ax.textContent = "older ticks";
  axis.append(ax);
  glEls.push(axis);
  const axisLabel = new CSS2DObject(axis);
  axisLabel.position.set(xOf(BACKENDS.length - 1) + 0.6, 0, zOf(DEPTH * 0.8));
  scene.add(axisLabel);

  const draw = (frames: ArenaFrame[], t: number) => {
    for (let b = 0; b < BACKENDS.length; b++) {
      for (let k = 0; k < DEPTH; k++) {
        const f = frames[t - 1 - k];
        const v = f ? f.long[b] : 0;
        const m = bars[b][k];
        m.visible = v > 0;
        m.scale.y = Math.max(0.001, v * UNIT);
        m.position.y = (v * UNIT) / 2;
      }
      const now = frames[t - 1]?.long[b] ?? 0;
      counts[b].el.textContent = String(now);
      counts[b].obj.position.set(xOf(b), now * UNIT + 0.16, zOf(0));
    }
  };
  const range = fig.querySelector<HTMLInputElement>('input[data-k="t"]');
  draw(simulate((fig.dataset.alg ?? "rr") as Algorithm), Number(range?.value ?? 60));
  fig.addEventListener("dg:frame", (e) => {
    const { frames, t } = (e as CustomEvent<{ frames: ArenaFrame[]; t: number }>).detail;
    draw(frames, t);
  });

  const tick = () => {
    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
    clampLabels(stage, glEls);
  };
  let onScreen = false;
  const loop = () => renderer.setAnimationLoop(onScreen && fig.dataset.view === "3d" && !document.hidden ? tick : null);
  new IntersectionObserver(([e]) => ((onScreen = e.isIntersecting), loop())).observe(stage);
  fig.addEventListener("dg:view", loop);
  document.addEventListener("visibilitychange", loop);
  new ResizeObserver(() => {
    if (!W() || !H()) return;
    camera.aspect = W() / H();
    camera.updateProjectionMatrix();
    if (!dragged) camera.position.copy(home());
    renderer.setSize(W(), H());
    labels.setSize(W(), H());
  }).observe(stage);
  host.querySelector("[data-reset3d]")?.addEventListener("click", () => {
    camera.position.copy(home());
    controls.target.copy(TARGET);
    dragged = false;
  });
  new MutationObserver(() => {
    nowMat.color.set(css("--color-primary"));
    pastMat.color.set(css("--color-text-faint"));
    floorMat.color.set(css("--color-text-faint"));
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent", "data-scheme"] });
}
