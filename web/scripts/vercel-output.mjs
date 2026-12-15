#!/usr/bin/env node
/**
 * vercel-output.mjs — turn the built `dist/` into a Vercel Build Output API (v3)
 * directory, `.vercel/output/`, for `vercel deploy --prebuilt --prod`.
 *
 * Why not `vercel build`: it re-reads the Vercel project's settings (framework
 * preset, root directory, build command) and could rebuild or re-root the site.
 * The deploy must publish EXACTLY the dist/ that the CI gates just checked,
 * because scripts/gen-csp-headers.mjs hashed THAT build's inline scripts into the
 * Content-Security-Policy. So this script packages dist/ as-is:
 *
 *   .vercel/output/static/        a copy of dist/ minus host config files
 *   .vercel/output/config.json    routes = dist/vercel.json's headers (incl. the
 *                                 generated CSP) converted by Vercel's own
 *                                 @vercel/routing-utils, a trailing-slash redirect
 *                                 (Astro builds every page as <dir>/index.html),
 *                                 then the filesystem, then 404.html if one exists
 *   .vercel/output/static/version.txt   the commit, so the smoke test can prove
 *                                 the production domain serves THIS deploy
 *
 * Usage: node scripts/vercel-output.mjs [--dist dist] [--out .vercel/output] [--version <sha>]
 */
import { access, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import routingUtils from "@vercel/routing-utils";

const { getTransformedRoutes } = routingUtils;

/** Host config files at the dist root that must not be served as public files. */
const HOST_FILES = new Set(["vercel.json", "_headers", "_redirects"]);

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Build `.vercel/output` from `distDir`. Throws (and writes nothing) when the
 * build is not deployable: no index.html, no dist/vercel.json, or no CSP on the
 * catch-all header block.
 */
export async function buildVercelOutput({ distDir, outDir, version } = {}) {
  const dist = path.resolve(distDir ?? "dist");
  const out = path.resolve(outDir ?? ".vercel/output");

  if (!(await exists(path.join(dist, "index.html")))) {
    throw new Error(`vercel-output: ${dist}/index.html is missing; build the site first`);
  }
  const cfgPath = path.join(dist, "vercel.json");
  if (!(await exists(cfgPath))) {
    throw new Error(`vercel-output: ${cfgPath} is missing (public/vercel.json is copied in by astro build)`);
  }
  const cfg = JSON.parse(await readFile(cfgPath, "utf8"));
  const headers = Array.isArray(cfg.headers) ? cfg.headers : [];
  const catchAll = headers.find((h) => h.source === "/(.*)");
  if (!catchAll || !catchAll.headers?.some((h) => h.key === "Content-Security-Policy" && h.value)) {
    throw new Error(
      "vercel-output: dist/vercel.json has no Content-Security-Policy on '/(.*)'; run scripts/gen-csp-headers.mjs",
    );
  }

  const { routes, error } = getTransformedRoutes({ trailingSlash: true, headers });
  if (error) throw new Error(`vercel-output: routing-utils rejected vercel.json: ${error.message}`);

  const tail = [{ handle: "filesystem" }];
  if (await exists(path.join(dist, "404.html"))) {
    tail.push({ src: "/(.*)", status: 404, dest: "/404.html" });
  }
  const config = { version: 3, routes: [...routes, ...tail] };

  await rm(out, { recursive: true, force: true });
  const staticDir = path.join(out, "static");
  await mkdir(staticDir, { recursive: true });
  await cp(dist, staticDir, {
    recursive: true,
    filter: (src) => !(path.dirname(src) === dist && HOST_FILES.has(path.basename(src))),
  });
  if (version) await writeFile(path.join(staticDir, "version.txt"), `${version}\n`, "utf8");
  await writeFile(path.join(out, "config.json"), `${JSON.stringify(config, null, 2)}\n`, "utf8");
  return config;
}

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i > -1 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildVercelOutput({
    distDir: argValue("--dist"),
    outDir: argValue("--out"),
    version: argValue("--version"),
  })
    .then((config) => {
      console.log(`vercel-output: .vercel/output written (${config.routes.length} routes)`);
    })
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
