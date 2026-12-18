/**
 * WebGL partition lag for the consumer-group sim (topic 6): partitions across,
 * recent seconds receding in depth, bar height = records waiting. Depth encodes
 * a real dimension (time), so the reader sees a backlog build or drain per
 * partition. Loaded only when the reader presses 3D; redraws on the sim's
 * `dg:group` event, reading the same controls and pure math (sim/mq.ts).
 */
import * as THREE from "three";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { runGroup } from "../../diagrams/sim/mq";
import { clampLabels, tokenColor } from "./util";

const DEPTH = 20; // seconds of history shown
const HEIGHT = 1.6; // tallest bar in the run, in scene units

interface Params {
  partitions: number;
  arrival: number;
  perMember: number;
  seconds: number;
}

export function mount(fig: HTMLElement, host: HTMLElement): void {
  const box0 = fig.querySelector<HTMLElement>(".dg-gp");
  const P = JSON.parse(box0?.dataset.simData ?? "{}") as Params;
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
  const TARGET = new THREE.Vector3(0, 0.5, -1.9);
  const OFFSET = new THREE.Vector3(2.4, 4.6, 10.2);
  const home = () => {
    const aspect = W() > 0 && H() > 0 ? W() / H() : 1.3;
    // Wide stages use OFFSET as is; only a stage narrower than about 1:1 pulls back.
    return TARGET.clone().add(OFFSET.clone().multiplyScalar(Math.min(1.6, Math.max(1, 1.05 / aspect))));
  };
  camera.position.copy(home());
  const controls = new OrbitControls(camera, labels.domElement);
  Object.assign(controls, { enablePan: false, enableZoom: false, enableDamping: true, rotateSpeed: 0.55, minPolarAngle: 0.3, maxPolarAngle: 1.45 });
  controls.target.copy(TARGET);
  let dragged = false;
  controls.addEventListener("start", () => (dragged = true));

  const nowMat = new THREE.MeshBasicMaterial({ color: css("--color-primary") });
  const pastMat = new THREE.MeshBasicMaterial({ color: css("--color-text-faint"), transparent: true, opacity: 0.5 });
  const floorMat = new THREE.LineBasicMaterial({ color: css("--color-text-faint"), transparent: true, opacity: 0.35 });
  const geo = new THREE.BoxGeometry(0.3, 1, 0.16);
  const n = P.partitions;
  const xOf = (p: number) => (p - (n - 1) / 2) * 0.42;
  const zOf = (k: number) => -k * 0.2; // k = 0 is the selected second, nearest the reader
  const bars: THREE.Mesh[][] = [];
  const glEls: HTMLElement[] = [];
  const counts: { obj: CSS2DObject; el: HTMLSpanElement; div: HTMLDivElement }[] = [];
  const el = (cls: string, text: string) => {
    const div = document.createElement("div");
    div.className = "dg-gl dg-gl-axis";
    const s = document.createElement("span");
    s.className = cls;
    s.textContent = text;
    div.append(s);
    glEls.push(div);
    return { div, s };
  };
  for (let p = 0; p < n; p++) {
    const col: THREE.Mesh[] = [];
    for (let k = 0; k < DEPTH; k++) {
      const m = new THREE.Mesh(geo, k === 0 ? nowMat : pastMat);
      m.position.set(xOf(p), 0, zOf(k));
      m.visible = false;
      scene.add(m);
      col.push(m);
    }
    bars.push(col);
    const name = el("dg-gl-eb", `P${p}`);
    const lab = new CSS2DObject(name.div);
    lab.position.set(xOf(p), -0.16, 0.28);
    scene.add(lab);
    const ct = el("dg-gl-ct", "");
    const cobj = new CSS2DObject(ct.div);
    scene.add(cobj);
    counts.push({ obj: cobj, el: ct.s, div: ct.div });
  }
  const pts: THREE.Vector3[] = [];
  for (let p = 0; p < n; p++) pts.push(new THREE.Vector3(xOf(p), 0, 0.2), new THREE.Vector3(xOf(p), 0, zOf(DEPTH)));
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), floorMat));
  const axis = el("dg-gl-eb", "older seconds");
  axis.div.classList.add("dg-gl-plate"); // may sit over tall back bars on a narrow stage
  const axisObj = new CSS2DObject(axis.div);
  scene.add(axisObj);

  const short = (x: number) => (x >= 1e4 ? `${Math.round(x / 1e3)}k` : x >= 1e3 ? `${(x / 1e3).toFixed(1).replace(/\.0$/, "")}k` : String(Math.round(x)));
  const draw = () => {
    const members = Number(fig.querySelector<HTMLInputElement>('input[data-k="m"]')?.value ?? 4);
    const t = Number(fig.querySelector<HTMLInputElement>('input[data-k="t"]')?.value ?? 0);
    const backlog = Number(box0?.dataset.backlog ?? 0);
    const run = runGroup(P.partitions, members, P.arrival, P.perMember, backlog, P.seconds);
    const peak = Math.max(1, ...run.lag.flat());
    const wide = W() >= 480;
    // Narrow stages: the right edge clamps the axis label onto the bars, so it
    // sits off the open left edge instead, anchored by its right side.
    axisObj.center.set(wide ? 0.5 : 1, 0.5);
    axisObj.position.set(wide ? xOf(n - 1) + 0.55 : xOf(0) - 0.6, 0, zOf(DEPTH * 0.8));
    for (let p = 0; p < n; p++) {
      for (let k = 0; k < DEPTH; k++) {
        const v = run.lag[t - k]?.[p] ?? 0;
        const h = (v / peak) * HEIGHT;
        const m = bars[p][k];
        m.visible = v > 0.5 && t - k >= 0;
        m.scale.y = Math.max(0.001, h);
        m.position.y = h / 2;
      }
      const now = run.lag[t]?.[p] ?? 0;
      counts[p].el.textContent = now > 0.5 ? short(now) : "";
      // CSS2DRenderer rewrites style.display every frame; Object3D.visible is the switch it keeps.
      // Narrow stages drop the per-bar counts (they collide); the 2D view and readout carry them.
      counts[p].obj.visible = wide && now > 0.5;
      counts[p].obj.position.set(xOf(p), (now / peak) * HEIGHT + 0.14, zOf(0));
    }
  };
  draw();
  fig.addEventListener("dg:group", draw);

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
    draw();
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
