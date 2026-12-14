/**
 * `@lib/pool` — the study page's shared, cached JSON loaders (quick check and
 * flashcards both read the topic's slim pool and the domain's explanations).
 *
 * The contract the tools rely on: one network request per URL per page, a failed
 * request is NOT cached (so the next open can retry after a blip), the two caches
 * are separate, and `explanationFor` never hands back the `<id>:r` rationale array.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetPoolCache,
  explanationFor,
  loadExplanations,
  loadPool,
  type ExplanationMap,
} from "./pool";

const POOL = "/questions/system-design/caching-and-cdn.slim.json";
const EXPL = "/questions/system-design/_explanations.json";

function ok(body: unknown) {
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
}
function fail(status: number) {
  return Promise.resolve({ ok: false, status, json: () => Promise.resolve(null) });
}

const fetchMock = vi.fn();

beforeEach(() => {
  __resetPoolCache();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadPool", () => {
  it("fetches a URL once and shares the promise", async () => {
    fetchMock.mockImplementation(() => ok([{ id: "q1" }]));
    const a = loadPool(POOL);
    const b = loadPool(POOL);
    expect(a).toBe(b);
    expect(await a).toEqual([{ id: "q1" }]);
    expect(await loadPool(POOL)).toEqual([{ id: "q1" }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(POOL);
  });

  it("caches per URL", async () => {
    fetchMock.mockImplementation((url: string) => ok([{ id: url }]));
    await loadPool(POOL);
    await loadPool("/questions/docker/images.slim.json");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects on an HTTP error, and does not cache the failure", async () => {
    fetchMock.mockImplementationOnce(() => fail(404));
    await expect(loadPool(POOL)).rejects.toThrow(/404/);
    fetchMock.mockImplementationOnce(() => ok([{ id: "q2" }]));
    expect(await loadPool(POOL)).toEqual([{ id: "q2" }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not cache a network failure either", async () => {
    fetchMock.mockImplementationOnce(() => Promise.reject(new TypeError("offline")));
    await expect(loadPool(POOL)).rejects.toThrow(/offline/);
    fetchMock.mockImplementationOnce(() => ok([]));
    expect(await loadPool(POOL)).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("loadExplanations", () => {
  it("has its own cache, separate from the pools", async () => {
    fetchMock.mockImplementation((url: string) => ok(url === EXPL ? { q1: "Because." } : []));
    await loadPool(EXPL.replace("_explanations", "pool"));
    const map = await loadExplanations(EXPL);
    await loadExplanations(EXPL);
    expect(map).toEqual({ q1: "Because." });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries after a failure", async () => {
    fetchMock.mockImplementationOnce(() => fail(500));
    await expect(loadExplanations(EXPL)).rejects.toThrow(/500/);
    fetchMock.mockImplementationOnce(() => ok({ q1: "Now." }));
    expect(await loadExplanations(EXPL)).toEqual({ q1: "Now." });
  });

  it("__resetPoolCache forgets every cached promise", async () => {
    fetchMock.mockImplementation(() => ok({}));
    await loadExplanations(EXPL);
    await loadPool(POOL);
    __resetPoolCache();
    await loadExplanations(EXPL);
    await loadPool(POOL);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe("explanationFor", () => {
  const map: ExplanationMap = {
    q1: "The why.",
    "q1:r": ["a", "b"],
  };

  it("returns the explanation string", () => {
    expect(explanationFor(map, "q1")).toBe("The why.");
  });

  it("returns '' when absent, and never the rationale array", () => {
    expect(explanationFor(map, "q9")).toBe("");
    expect(explanationFor(map, "q1:r")).toBe("");
  });
});

describe("loadPool normalises options", () => {
  it("joins an unquoted-YAML option object back into its authored text", async () => {
    __resetPoolCache();
    const pool = [{ id: "q9", options: ["plain", { "Set Cache-Control": "no-store" }] }];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(pool), { status: 200 })));
    const qs = await loadPool("/questions/x/norm.slim.json");
    expect(qs[0].options).toEqual(["plain", "Set Cache-Control: no-store"]);
    vi.unstubAllGlobals();
  });
});
