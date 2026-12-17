/**
 * WebGL globe view for a flow figure (spec §3.4 "globe"). Loaded only when the
 * reader presses 3D. Sites and per-mode legs come from the figure's
 * `data-scene` (a GlobeScene); the figure's flow mode buttons drive it via
 * the `dg:mode` event. Behaviour from the approved prototype:
 * - abstract dot sphere + graticule, no geographic data;
 * - lifted great-circle arcs (src/diagrams/sim/geo.ts) that never dip under;
 * - drag orbits, zoom/pan off (page scroll never hijacked), Reset view;
 * - camera frames the longest leg; labels hide on the far side;
 * - render loop only while on screen; pixel ratio ≤ 2; token colours, re-themed;
 * - reduced motion: no travelling packet, the camera jumps instead of easing.
 */
import * as THREE from "three";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { GlobeScene } from "../../diagrams/schema";
import { arcPoints, framingPolar, ll } from "../../diagrams/sim/geo";
import { clampLabels, tokenColor } from "./util";

const R = 1;
const SPEED = 1.1; // world units per second (illustrative)
const v3 = (p: [number, number, number]) => new THREE.Vector3(p[0], p[1], p[2]);

function reduced(): boolean {
  return document.documentElement.dataset.motion === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function mount(fig: HTMLElement, host: HTMLElement): void {
  const scene3 = JSON.parse(fig.dataset.scene ?? "{}") as GlobeScene;
  const css = (name: string) => tokenColor(getComputedStyle(fig).getPropertyValue(name).trim()).color;
  const alpha = (name: string) => tokenColor(getComputedStyle(fig).getPropertyValue(name).trim()).alpha;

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
  const camera = new THREE.PerspectiveCamera(30, W() / H(), 0.1, 100);
  const HOME = new THREE.Vector3(0, 1.15, 4.6);
  camera.position.copy(HOME);
  const controls = new OrbitControls(camera, labels.domElement);
  Object.assign(controls, { enablePan: false, enableZoom: false, enableDamping: true, rotateSpeed: 0.55, minPolarAngle: 0.5, maxPolarAngle: 2.3 });

  const globe = new THREE.Group();
  scene.add(globe);
  const bodyMat = new THREE.MeshBasicMaterial({ color: css("--color-surface-2") });
  globe.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.994, 72, 54), bodyMat));
  const rimMat = new THREE.MeshBasicMaterial({ color: css("--color-border-2"), side: THREE.BackSide, transparent: true, opacity: 0.5 * alpha("--color-border-2") });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.018, 72, 54), rimMat));
  const N = 3200;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = i * Math.PI * (3 - Math.sqrt(5));
    pos.set([Math.cos(th) * r, y, Math.sin(th) * r], i * 3);
  }
  const dotsGeo = new THREE.BufferGeometry();
  dotsGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const dotsMat = new THREE.PointsMaterial({ color: css("--color-text-faint"), size: 0.011, transparent: true, opacity: 0.55 });
  globe.add(new THREE.Points(dotsGeo, dotsMat));
  const gratMat = new THREE.LineBasicMaterial({ color: css("--color-text-faint"), transparent: true, opacity: 0.22 });
  const line = (pts: THREE.Vector3[], mat: THREE.Material) => new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
  for (let lat = -60; lat <= 60; lat += 30) {
    const p: THREE.Vector3[] = [];
    for (let lon = -180; lon <= 180; lon += 3) p.push(v3(ll(lat, lon, R * 1.001)));
    globe.add(line(p, gratMat));
  }
  for (let lon = -180; lon < 180; lon += 30) {
    const p: THREE.Vector3[] = [];
    for (let lat = -90; lat <= 90; lat += 3) p.push(v3(ll(lat, lon, R * 1.001)));
    globe.add(line(p, gratMat));
  }

  const markMat = new THREE.MeshBasicMaterial({ color: css("--color-text-faint") });
  const onMat = new THREE.MeshBasicMaterial({ color: css("--color-primary") });
  const badMat = new THREE.MeshBasicMaterial({ color: css("--color-incorrect") });
  const sites = new Map<string, { v: THREE.Vector3; mesh: THREE.Mesh; div: HTMLElement; label: CSS2DObject }>();
  for (const [id, s] of Object.entries(scene3.sites)) {
    const v = v3(ll(s.lat, s.lon, R * 1.004));
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 12), markMat);
    mesh.position.copy(v);
    globe.add(mesh);
    const div = document.createElement("div");
    div.className = "dg-gl";
    const eb = document.createElement("span");
    eb.className = "dg-gl-eb";
    eb.textContent = s.eyebrow + (s.illustrative ? " · illustrative" : "");
    const nm = document.createElement("span");
    nm.className = "dg-gl-nm";
    nm.textContent = s.label;
    div.append(eb, nm);
    const label = new CSS2DObject(div);
    label.position.copy(v3(ll(s.lat, s.lon, R * 1.01)));
    if (s.anchor) label.center.set(s.anchor[0], s.anchor[1]);
    globe.add(label);
    sites.set(id, { v, mesh, div, label });
  }

  const labelEls = [...sites.values()].map((s) => s.div);

  const arcs = new Map<string, { curve: THREE.CatmullRomCurve3; faint: THREE.Line; tube: THREE.Mesh; len: number; from: string }>();
  const arcFor = (a: string, b: string) => {
    const k = [a, b].sort().join("|");
    const hit = arcs.get(k);
    if (hit) return hit;
    const A = sites.get(a)!;
    const B = sites.get(b)!;
    const curve = new THREE.CatmullRomCurve3(arcPoints([A.v.x, A.v.y, A.v.z], [B.v.x, B.v.y, B.v.z], R).map(v3));
    const faint = line(curve.getPoints(80), new THREE.LineBasicMaterial({ color: css("--color-text-faint"), transparent: true, opacity: 0.4 }));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.0055, 8, false), onMat);
    tube.visible = false;
    globe.add(faint, tube);
    const arc = { curve, faint, tube, len: curve.getLength(), from: a };
    arcs.set(k, arc);
    return arc;
  };
  for (const legs of [...Object.values(scene3.legs), ...Object.values(scene3.failing ?? {})]) for (const [a, b] of legs) arcFor(a, b);

  const packet = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 12), onMat);
  globe.add(packet);

  let legs: { arc: ReturnType<typeof arcFor>; reverse: boolean; dur: number }[] = [];
  let total = 1;
  let t0 = performance.now();
  let targetRot = 0;
  let userMoved = false;
  const camTarget = HOME.clone();
  controls.addEventListener("start", () => (userMoved = true));

  const apply = (mode: string) => {
    for (const a of arcs.values()) {
      a.tube.visible = false;
      a.tube.material = onMat;
    }
    for (const s of sites.values()) {
      s.mesh.material = markMat;
      s.div.classList.remove("is-on", "is-bad", "is-end");
    }
    const live = scene3.legs[mode] ?? [];
    const bad = scene3.failing?.[mode] ?? [];
    for (const [a, b] of bad) {
      const arc = arcFor(a, b);
      arc.tube.visible = true;
      arc.tube.material = badMat;
      sites.get(b)!.mesh.material = badMat;
      sites.get(b)!.div.classList.add("is-bad");
      // The healthy end of a failing leg keeps a neutral label, so the red arc is never unnamed.
      sites.get(a)!.div.classList.add("is-end");
    }
    legs = live.map(([a, b]) => {
      const arc = arcFor(a, b);
      arc.tube.visible = true;
      for (const id of [a, b]) {
        sites.get(id)!.mesh.material = onMat;
        sites.get(id)!.div.classList.add("is-on");
      }
      return { arc, reverse: arc.from !== a, dur: Math.max(0.35, arc.len / SPEED) };
    });
    total = legs.reduce((s, l) => s + l.dur, 0) + 0.9;
    t0 = performance.now();
    const all = [...legs.map((l) => l.arc), ...bad.map(([a, b]) => arcFor(a, b))];
    if (all.length) {
      // Turn the globe so the longest leg (the expensive one) faces the camera.
      const longest = all.reduce((x, y) => (y.len > x.len ? y : x));
      const mid = longest.curve.getPoint(0.5);
      targetRot = -Math.atan2(mid.x, mid.z);
      const polar = framingPolar([mid.x, mid.y, mid.z]);
      camTarget.set(0, Math.cos(polar), Math.sin(polar)).multiplyScalar(HOME.length());
    }
    userMoved = false;
  };
  apply(fig.dataset.mode ?? Object.keys(scene3.legs)[0]);
  fig.addEventListener("dg:mode", (e) => apply(String((e as CustomEvent).detail)));

  const placePacket = (now: number) => {
    if (reduced() || !legs.length) {
      packet.visible = false;
      return;
    }
    packet.visible = true;
    // A mode click sets t0 after this frame's rAF timestamp, so clamp: a negative
    // t would ask the curve for a point outside [0, 1] and throw.
    let t = (Math.max(0, now - t0) / 1000) % total;
    for (const l of legs) {
      if (t <= l.dur) {
        const u = Math.min(1, t / l.dur);
        packet.position.copy(l.arc.curve.getPoint(l.reverse ? 1 - u : u));
        return;
      }
      t -= l.dur;
    }
    packet.visible = false;
  };

  const camPos = new THREE.Vector3();
  const wp = new THREE.Vector3();
  const tick = (now: number) => {
    let d = targetRot - globe.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    globe.rotation.y += reduced() ? d : d * 0.06;
    placePacket(now);
    if (!userMoved) {
      if (reduced()) camera.position.copy(camTarget);
      else camera.position.lerp(camTarget, 0.05);
      camera.lookAt(0, 0, 0);
    }
    controls.update();
    camera.getWorldPosition(camPos);
    for (const s of sites.values()) {
      s.mesh.getWorldPosition(wp);
      // Label only the sites in the current mode, and only on the near side.
      const active = ["is-on", "is-bad", "is-end"].some((c) => s.div.classList.contains(c));
      s.label.visible = active && wp.dot(camPos) > R * R * 1.02;
    }
    renderer.render(scene, camera);
    labels.render(scene, camera);
    clampLabels(stage, labelEls);
  };

  // Render only while visible on screen and in 3D view.
  let onScreen = false;
  const loop = () => renderer.setAnimationLoop(onScreen && fig.dataset.view === "3d" && !document.hidden ? tick : null);
  new IntersectionObserver(([e]) => ((onScreen = e.isIntersecting), loop())).observe(stage);
  fig.addEventListener("dg:view", loop);
  document.addEventListener("visibilitychange", loop);
  new ResizeObserver(() => {
    camera.aspect = W() / H();
    camera.updateProjectionMatrix();
    renderer.setSize(W(), H());
    labels.setSize(W(), H());
  }).observe(stage);
  host.querySelector("[data-reset3d]")?.addEventListener("click", () => {
    userMoved = false;
    controls.target.set(0, 0, 0);
  });
  // Re-theme when the reader changes theme or accent.
  new MutationObserver(() => {
    bodyMat.color.set(css("--color-surface-2"));
    rimMat.color.set(css("--color-border-2"));
    dotsMat.color.set(css("--color-text-faint"));
    gratMat.color.set(css("--color-text-faint"));
    markMat.color.set(css("--color-text-faint"));
    onMat.color.set(css("--color-primary"));
    badMat.color.set(css("--color-incorrect"));
    for (const a of arcs.values()) (a.faint.material as THREE.LineBasicMaterial).color.set(css("--color-text-faint"));
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent", "data-scheme"] });
}
