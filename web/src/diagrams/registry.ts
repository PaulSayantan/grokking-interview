/**
 * Every hand-tailored spec, discovered from `./system-design/<topic>/<stem>.ts`
 * (spec §3.1). Used at build time by the remark plugin and by the drift tests;
 * the client never imports it.
 */
import type { DiagramSpec } from "./schema";

const modules = import.meta.glob<{ default: DiagramSpec }>("./system-design/*/*.ts", { eager: true });

export interface SpecEntry {
  file: string;
  topic: string;
  stem: string;
  spec: DiagramSpec;
}

export const SPECS: SpecEntry[] = Object.entries(modules)
  .map(([file, mod]) => {
    const m = file.match(/\/system-design\/([^/]+)\/([^/]+)\.ts$/);
    if (!m) throw new Error(`diagrams: unexpected spec path ${file}`);
    return { file, topic: m[1], stem: m[2], spec: mod.default };
  })
  .sort((a, b) => a.file.localeCompare(b.file));

export function byHash(topic: string, hash: string): DiagramSpec | undefined {
  return SPECS.find((e) => e.topic === topic && e.spec.source.kind === "mermaid" && e.spec.source.hash === hash)?.spec;
}

export function anchored(topic: string): DiagramSpec[] {
  return SPECS.filter((e) => e.topic === topic && e.spec.source.kind === "new").map((e) => e.spec);
}
