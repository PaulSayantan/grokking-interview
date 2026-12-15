/**
 * scripts/vercel-output.mjs packages dist/ as a Vercel Build Output API directory
 * for `vercel deploy --prebuilt --prod`. These tests pin the three things the
 * production deploy depends on: the generated CSP (and the other security
 * headers) reach config.json's routes, host config files are never served as
 * public files, and an undeployable build fails instead of shipping.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildVercelOutput } from "../../scripts/vercel-output.mjs";

const CSP = "default-src 'self'; script-src 'self' 'sha256-abc='";

let root: string;
let dist: string;
let out: string;

async function writeDist(vercelJson: unknown) {
  await mkdir(path.join(dist, "catalog"), { recursive: true });
  await writeFile(path.join(dist, "index.html"), "<!doctype html><title>home</title>");
  await writeFile(path.join(dist, "catalog", "index.html"), "<!doctype html><title>catalog</title>");
  await writeFile(path.join(dist, "_headers"), "/*\n  Content-Security-Policy: x\n");
  await writeFile(path.join(dist, "vercel.json"), JSON.stringify(vercelJson));
}

const validConfig = {
  headers: [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: CSP },
      ],
    },
    { source: "/_astro/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
  ],
};

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "vercel-output-"));
  dist = path.join(root, "dist");
  out = path.join(root, ".vercel", "output");
  await mkdir(dist, { recursive: true });
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("buildVercelOutput", () => {
  it("writes a v3 config whose routes carry the CSP and the other headers, then the filesystem", async () => {
    await writeDist(validConfig);
    await buildVercelOutput({ distDir: dist, outDir: out, version: "abc1234" });
    const config = JSON.parse(await readFile(path.join(out, "config.json"), "utf8"));
    expect(config.version).toBe(3);
    const catchAll = config.routes.find(
      (r: { headers?: Record<string, string>; continue?: boolean }) =>
        r.continue && r.headers?.["Content-Security-Policy"],
    );
    expect(catchAll.headers["Content-Security-Policy"]).toBe(CSP);
    expect(catchAll.headers["X-Frame-Options"]).toBe("DENY");
    const cache = config.routes.find(
      (r: { headers?: Record<string, string> }) => r.headers?.["Cache-Control"],
    );
    expect(cache.src).toContain("_astro");
    // Trailing-slash redirect (Astro builds <dir>/index.html) comes before the filesystem.
    const redirect = config.routes.findIndex((r: { status?: number }) => r.status === 308);
    const fs = config.routes.findIndex((r: { handle?: string }) => r.handle === "filesystem");
    expect(redirect).toBeGreaterThan(-1);
    expect(fs).toBe(config.routes.length - 1);
    expect(redirect).toBeLessThan(fs);
  });

  it("copies the site into static/ but never the host config files, and stamps version.txt", async () => {
    await writeDist(validConfig);
    await buildVercelOutput({ distDir: dist, outDir: out, version: "abc1234" });
    const s = path.join(out, "static");
    expect(existsSync(path.join(s, "index.html"))).toBe(true);
    expect(existsSync(path.join(s, "catalog", "index.html"))).toBe(true);
    expect(existsSync(path.join(s, "vercel.json"))).toBe(false);
    expect(existsSync(path.join(s, "_headers"))).toBe(false);
    expect((await readFile(path.join(s, "version.txt"), "utf8")).trim()).toBe("abc1234");
  });

  it("adds a 404 route only when the build has a 404.html", async () => {
    await writeDist(validConfig);
    let config = await buildVercelOutput({ distDir: dist, outDir: out });
    expect(config.routes.some((r: { status?: number }) => r.status === 404)).toBe(false);
    await writeFile(path.join(dist, "404.html"), "<!doctype html><title>404</title>");
    config = await buildVercelOutput({ distDir: dist, outDir: out });
    expect(config.routes.at(-1)).toEqual({ src: "/(.*)", status: 404, dest: "/404.html" });
  });

  it("refuses to package a build without a CSP on the catch-all block", async () => {
    await writeDist({ headers: [{ source: "/(.*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] }] });
    await expect(buildVercelOutput({ distDir: dist, outDir: out })).rejects.toThrow(/Content-Security-Policy/);
    expect(existsSync(out)).toBe(false);
  });

  it("refuses to package an empty build", async () => {
    await writeFile(path.join(dist, "vercel.json"), JSON.stringify(validConfig));
    await expect(buildVercelOutput({ distDir: dist, outDir: out })).rejects.toThrow(/index\.html/);
  });

  it("replaces a stale output directory instead of merging into it", async () => {
    await writeDist(validConfig);
    await mkdir(path.join(out, "static"), { recursive: true });
    await writeFile(path.join(out, "static", "stale.html"), "old");
    await buildVercelOutput({ distDir: dist, outDir: out });
    expect(existsSync(path.join(out, "static", "stale.html"))).toBe(false);
  });
});
