/**
 * Palette action registry tests (Task 0.3).
 *
 * The registry lives on `window.__ipActions` so ClientRouter swaps keep every
 * registration. In this node environment `globalThis` stands in for `window`.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  TOOL_ACTION_IDS,
  TOOL_PLACEHOLDER_HINT,
  bindActionEvents,
  getAction,
  listActions,
  registerAction,
  registerToolPlaceholders,
  runAction,
} from "./actions";

const g = globalThis as unknown as {
  __ipActions?: Map<string, unknown>;
  __ipActionEventsBound?: boolean;
};

beforeEach(() => {
  delete g.__ipActions;
  delete g.__ipActionEventsBound;
});

describe("registerAction / listActions", () => {
  it("starts empty and stores the registry on the global object", () => {
    expect(listActions()).toEqual([]);
    registerAction({ id: "a", title: "Alpha", run: () => {} });
    expect(g.__ipActions).toBeInstanceOf(Map);
    expect(g.__ipActions?.has("a")).toBe(true);
  });

  it("lists actions as palette items in registration order", () => {
    registerAction({ id: "a", title: "Alpha", hint: "first", keywords: "x y", run: () => {} });
    registerAction({ id: "b", title: "Beta", run: () => {} });
    expect(listActions()).toEqual([
      { id: "action:a", kind: "action", title: "Alpha", hint: "first", keywords: "x y", disabled: false },
      { id: "action:b", kind: "action", title: "Beta", hint: undefined, keywords: undefined, disabled: false },
    ]);
  });

  it("replaces an existing id in place (order kept, newest definition wins)", () => {
    const first = vi.fn();
    const second = vi.fn();
    registerAction({ id: "a", title: "Alpha", run: first });
    registerAction({ id: "b", title: "Beta", run: () => {} });
    registerAction({ id: "a", title: "Alpha v2", run: second });
    expect(listActions().map((i) => i.title)).toEqual(["Alpha v2", "Beta"]);
    runAction("a");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });

  it("marks an action disabled when enabled() is false, evaluated at list time", () => {
    let on = false;
    registerAction({ id: "a", title: "Alpha", run: () => {}, enabled: () => on });
    expect(listActions()[0].disabled).toBe(true);
    on = true;
    expect(listActions()[0].disabled).toBe(false);
  });

  it("treats a throwing enabled() as disabled", () => {
    registerAction({
      id: "a",
      title: "Alpha",
      run: () => {},
      enabled: () => {
        throw new Error("boom");
      },
    });
    expect(listActions()[0].disabled).toBe(true);
  });
});

describe("runAction", () => {
  it("runs an enabled action and reports true", () => {
    const run = vi.fn();
    registerAction({ id: "a", title: "Alpha", run });
    expect(runAction("a")).toBe(true);
    expect(run).toHaveBeenCalledOnce();
  });

  it("refuses unknown and disabled ids", () => {
    const run = vi.fn();
    registerAction({ id: "off", title: "Off", run, enabled: () => false });
    expect(runAction("nope")).toBe(false);
    expect(runAction("off")).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("registerToolPlaceholders", () => {
  it("pre-lists flashcards, timer and calculator as disabled with the hint", () => {
    registerToolPlaceholders();
    const items = listActions();
    expect(items.map((i) => i.id)).toEqual(TOOL_ACTION_IDS.map((id) => `action:${id}`));
    expect(TOOL_ACTION_IDS).toEqual(["flashcards", "timer", "calculator"]);
    for (const i of items) {
      expect(i.disabled).toBe(true);
      expect(i.hint).toBe(TOOL_PLACEHOLDER_HINT);
    }
    expect(TOOL_PLACEHOLDER_HINT).toBe("Available on topic pages");
  });

  it("never overwrites a real registration", () => {
    const run = vi.fn();
    registerAction({ id: "timer", title: "Interview timer", run });
    registerToolPlaceholders();
    const timer = listActions().find((i) => i.id === "action:timer");
    expect(timer?.title).toBe("Interview timer");
    expect(timer?.disabled).toBe(false);
    expect(runAction("timer")).toBe(true);
    expect(run).toHaveBeenCalledOnce();
  });
});

describe("bindActionEvents", () => {
  function fakeDoc() {
    const handlers: ((e: Event) => void)[] = [];
    return {
      handlers,
      addEventListener: vi.fn((type: string, fn: (e: Event) => void) => {
        if (type === "ip:action") handlers.push(fn);
      }),
      fire(id: unknown) {
        for (const h of handlers) h({ detail: { id } } as unknown as Event);
      },
    };
  }

  it("binds the ip:action listener once and runs registered, enabled ids", () => {
    const doc = fakeDoc();
    const run = vi.fn();
    const off = vi.fn();
    registerAction({ id: "go", title: "Go", run });
    registerAction({ id: "off", title: "Off", run: off, enabled: () => false });
    bindActionEvents(doc as unknown as Document);
    bindActionEvents(doc as unknown as Document);
    expect(doc.handlers).toHaveLength(1);
    doc.fire("go");
    doc.fire("off");
    doc.fire("missing");
    doc.fire(42);
    expect(run).toHaveBeenCalledOnce();
    expect(off).not.toHaveBeenCalled();
  });

  it("reports unknown or disabled string ids to onUnavailable", () => {
    const doc = fakeDoc();
    const missed = vi.fn();
    registerAction({ id: "go", title: "Go", run: () => {} });
    registerAction({ id: "off", title: "Off", run: () => {}, enabled: () => false });
    bindActionEvents(doc as unknown as Document, missed);
    doc.fire("go");
    doc.fire("off");
    doc.fire("missing");
    doc.fire(42);
    expect(missed.mock.calls).toEqual([["off"], ["missing"]]);
  });
});

describe("getAction", () => {
  it("returns the registered definition or undefined", () => {
    registerAction({ id: "a", title: "Alpha", run: () => {} });
    expect(getAction("a")?.title).toBe("Alpha");
    expect(getAction("b")).toBeUndefined();
  });
});
