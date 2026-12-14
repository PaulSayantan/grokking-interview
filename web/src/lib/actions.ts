/**
 * Palette action registry (Task 0.3).
 *
 * Any script can `registerAction({ id, title, run })`; the ⌘K palette lists them
 * under "Actions" and the rail tool buttons reach them through the document
 * `"ip:action"` CustomEvent (`detail: { id }`).
 *
 * The registry is a Map on `window.__ipActions` (here `globalThis`, which IS
 * `window` in a browser and lets the unit tests run in node). It lives on the
 * window rather than in module scope so a registration survives ClientRouter
 * swaps and duplicate module instances. `registerAction` replaces an existing id
 * in place, so re-running a page script on `astro:page-load` is idempotent.
 *
 * Import from "@lib/actions".
 */
import type { PaletteItem } from "./palette";

export interface PaletteAction {
  id: string;
  title: string;
  hint?: string;
  keywords?: string;
  run: () => void;
  /** Evaluated every time the palette lists actions. Absent = always enabled. */
  enabled?: () => boolean;
}

/** Rail tool ids. Phase 1 registers the real tools; until then they are placeholders. */
export const TOOL_ACTION_IDS = ["flashcards", "timer", "calculator"] as const;
export const TOOL_PLACEHOLDER_HINT = "Available on topic pages";

const TOOL_TITLES: Record<(typeof TOOL_ACTION_IDS)[number], string> = {
  flashcards: "Flashcards",
  timer: "Interview timer",
  calculator: "Back-of-envelope calculator",
};

/** Palette item ids for actions carry this prefix so they never collide with Go to ids. */
export const ACTION_ITEM_PREFIX = "action:";

interface ActionHost {
  __ipActions?: Map<string, PaletteAction>;
  __ipActionEventsBound?: boolean;
}

const host = () => globalThis as unknown as ActionHost;

function registry(): Map<string, PaletteAction> {
  const h = host();
  if (!(h.__ipActions instanceof Map)) h.__ipActions = new Map();
  return h.__ipActions;
}

function isEnabled(a: PaletteAction): boolean {
  if (!a.enabled) return true;
  try {
    return Boolean(a.enabled());
  } catch {
    return false;
  }
}

/** Add or replace (same id) an action. */
export function registerAction(a: PaletteAction): void {
  registry().set(a.id, a);
}

/** Every registered action as a palette item, in registration order. */
export function listActions(): PaletteItem[] {
  return [...registry().values()].map((a) => ({
    id: ACTION_ITEM_PREFIX + a.id,
    kind: "action" as const,
    title: a.title,
    hint: a.hint,
    keywords: a.keywords,
    disabled: !isEnabled(a),
  }));
}

/** The action id behind a palette item produced by `listActions`. */
export function actionIdOf(item: PaletteItem): string {
  return item.id.startsWith(ACTION_ITEM_PREFIX)
    ? item.id.slice(ACTION_ITEM_PREFIX.length)
    : item.id;
}

/** Run a registered, enabled action. Returns false when unknown or disabled. */
export function runAction(id: string): boolean {
  const a = registry().get(id);
  if (!a || !isEnabled(a)) return false;
  a.run();
  return true;
}

/**
 * Pre-list the rail tools as disabled placeholders. Never overwrites an id that is
 * already registered, so a real Phase 1 tool wins whichever script runs first.
 */
export function registerToolPlaceholders(): void {
  const reg = registry();
  for (const id of TOOL_ACTION_IDS) {
    if (reg.has(id)) continue;
    reg.set(id, {
      id,
      title: TOOL_TITLES[id],
      hint: TOOL_PLACEHOLDER_HINT,
      run: () => {},
      enabled: () => false,
    });
  }
}

/**
 * Listen (once per window) for `"ip:action"` events from the rail tool buttons and
 * run the action when it is registered and enabled. `onUnavailable` (optional) gets
 * the id otherwise, so the loader can open the palette on the disabled row and its
 * hint instead of the click doing nothing.
 */
export function bindActionEvents(
  doc: Document = document,
  onUnavailable?: (id: string) => void,
): void {
  const h = host();
  if (h.__ipActionEventsBound) return;
  h.__ipActionEventsBound = true;
  doc.addEventListener("ip:action", (e: Event) => {
    const id = (e as CustomEvent<{ id?: unknown }>).detail?.id;
    if (typeof id !== "string") return;
    if (!runAction(id)) onUnavailable?.(id);
  });
}

/** The registered action with this id, if any (title lookup for the loader). */
export function getAction(id: string): PaletteAction | undefined {
  return registry().get(id);
}
