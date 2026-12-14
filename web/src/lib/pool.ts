/**
 * Shared, cached client-side loaders for a topic's slim question pool and its
 * domain's lazy explanations map. Used by the study-page tools (section quick
 * check, flashcards) so one page never fetches the same JSON twice.
 *
 * URLs come from the study page's `<main data-pool data-explanations>` contract
 * (CONTRACT §15): `/questions/<d>/<s>.slim.json` and
 * `/questions/<d>/_explanations.json`. A failed fetch is NOT cached, so a retry
 * after a network blip can succeed.
 */
import type { Question } from "./types";
import { optionText } from "./reflow";

/** `_explanations.json`: `id -> explanation`, plus `id:r -> rationales[]`. */
export type ExplanationMap = Record<string, string | string[]>;

const raw = new Map<string, Promise<Question[]>>();
const pools = new Map<string, Promise<Question[]>>();
const explanations = new Map<string, Promise<ExplanationMap>>();

function cachedJson<T>(cache: Map<string, Promise<T>>, url: string): Promise<T> {
  const hit = cache.get(url);
  if (hit) return hit;
  const p = fetch(url).then((res) => {
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res.json() as Promise<T>;
  });
  cache.set(url, p);
  p.catch(() => cache.delete(url));
  return p;
}

/**
 * Options are normalised to strings here, once, for every consumer: some
 * authored options are unquoted YAML (`- Key: value`) that parse as OBJECTS, and
 * rendering one as a Preact child throws ("Objects are not valid as a child").
 */
export function loadPool(url: string): Promise<Question[]> {
  const hit = pools.get(url);
  if (hit) return hit;
  const p = cachedJson(raw, url).then((qs) =>
    Array.isArray(qs)
      ? qs.map((q) => (Array.isArray(q.options) ? { ...q, options: q.options.map(optionText) } : q))
      : qs,
  );
  pools.set(url, p);
  p.catch(() => pools.delete(url));
  return p;
}

export function loadExplanations(url: string): Promise<ExplanationMap> {
  return cachedJson(explanations, url);
}

/** The explanation text for one question, or "" when absent. */
export function explanationFor(map: ExplanationMap, id: string): string {
  const v = map[id];
  return typeof v === "string" ? v : "";
}

/** Test hook: forget every cached promise. */
export function __resetPoolCache(): void {
  raw.clear();
  pools.clear();
  explanations.clear();
}
