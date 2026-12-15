/**
 * Production deploys are opt-in: a push to main deploys only when a pushed commit
 * carries the `Deploy: production` git trailer. The rule is ONE script,
 * web/scripts/deploy-decision.sh; the Deploy workflow's `decide` job enforces it
 * and the repo's git hooks (.githooks/) preview it locally. These tests pin the
 * rule, both hooks, and the workflow wiring that makes the rule binding.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const RULE = path.join(repoRoot, "web/scripts/deploy-decision.sh");
const PRE_PUSH = path.join(repoRoot, ".githooks/pre-push");
const COMMIT_MSG = path.join(repoRoot, ".githooks/commit-msg");
const ZERO = "0".repeat(40);

const DEPLOY_MSG = "feat: ship it\n\nWhy it ships.\n\nDeploy: production\nCo-Authored-By: A <a@example.invalid>\n";

// The throwaway repos below hold synthetic commits and are never pushed, so they
// must not inherit this machine's git config (system hooks, signing, templates):
// that would make the tests slow and machine-dependent.
const gitEnv = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.invalid",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.invalid",
};

let dir: string;

function run(cmd: string, args: string[], input?: string) {
  const r = spawnSync(cmd, args, { cwd: dir, env: gitEnv, input, encoding: "utf8" });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

function git(...args: string[]): string {
  const r = run("git", args);
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function commit(message: string): string {
  const file = path.join(dir, ".git", "TEST_MSG");
  writeFileSync(file, message);
  git("commit", "-q", "--allow-empty", "-F", file);
  return git("rev-parse", "HEAD");
}

function decide(base: string, head: string) {
  const r = run("sh", [RULE, "range", base, head]);
  const kv = Object.fromEntries(
    r.stdout
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
  return { status: r.status, deploy: kv.deploy, reason: kv.reason ?? "", stderr: r.stderr };
}

function checkMsg(message: string) {
  const file = path.join(dir, "COMMIT_EDITMSG");
  writeFileSync(file, message);
  return run("sh", [COMMIT_MSG, file]);
}

function prePush(lines: string[]) {
  return run("sh", [PRE_PUSH, "origin", "https://example.invalid/repo.git"], lines.join("\n") + "\n");
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "deploy-rule-"));
  git("init", "-q");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("deploy rule: range", () => {
  it("runs CI only for a push without the trailer", () => {
    const base = commit("chore: base\n");
    const head = commit("docs: roadmap\n");
    const d = decide(base, head);
    expect(d.status).toBe(0);
    expect(d.deploy).toBe("false");
    expect(d.reason).toContain("in 1 commit(s)");
  });

  it("deploys when the head commit carries the trailer beside Co-Authored-By", () => {
    const base = commit("chore: base\n");
    const head = commit(DEPLOY_MSG);
    const d = decide(base, head);
    expect(d.deploy).toBe("true");
    expect(d.reason).toContain(head.slice(0, 7));
    expect(d.reason).toContain('"feat: ship it"');
  });

  it("deploys when ANY commit in the pushed range carries it", () => {
    const base = commit("chore: base\n");
    commit(DEPLOY_MSG);
    const head = commit("docs: later note\n");
    const d = decide(base, head);
    expect(d.deploy).toBe("true");
    expect(d.reason).toContain("feat: ship it");
  });

  it("ignores a trailer that is already behind the remote tip", () => {
    const base = commit(DEPLOY_MSG);
    const head = commit("docs: later note\n");
    expect(decide(base, head).deploy).toBe("false");
  });

  it("matches the key and the value case-insensitively", () => {
    const base = commit("chore: base\n");
    const head = commit("feat: x\n\ndeploy: Production\n");
    expect(decide(base, head).deploy).toBe("true");
  });

  it("does not deploy on any other value", () => {
    const base = commit("chore: base\n");
    const head = commit("feat: x\n\nDeploy: staging\n");
    expect(decide(base, head).deploy).toBe("false");
  });

  it("does not deploy when the Deploy line is outside the trailer block", () => {
    const base = commit("chore: base\n");
    const head = commit("feat: x\n\nDeploy: production\n\nMore prose after it.\n");
    expect(decide(base, head).deploy).toBe("false");
  });

  it("checks only the head commit for a new branch (all-zero base)", () => {
    const withTrailer = commit(DEPLOY_MSG);
    const plain = commit("docs: later note\n");
    const d = decide(ZERO, plain);
    expect(d.deploy).toBe("false");
    expect(d.reason).toContain("new branch");
    expect(decide(ZERO, withTrailer).deploy).toBe("true");
  });

  it("falls back to the head commit when the base is not in the clone (force push)", () => {
    const head = commit(DEPLOY_MSG);
    const d = decide("deadbeef".repeat(5), head);
    expect(d.deploy).toBe("true");
    expect(d.reason).toContain("force push");
  });

  it("fails loudly when the head is not a commit", () => {
    commit("chore: base\n");
    const d = decide(ZERO, "deadbeef".repeat(5));
    expect(d.status).toBe(2);
    expect(d.stderr).toContain("not a commit");
  });
});

describe("commit-msg hook", () => {
  it("passes a message with no Deploy line silently", () => {
    const r = checkMsg("fix(web): tidy\n\nCo-Authored-By: A <a@example.invalid>\n");
    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
  });

  it("accepts the trailer and says the push will deploy", () => {
    const r = checkMsg(DEPLOY_MSG);
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("deploys production");
  });

  it("rejects an unknown value", () => {
    const r = checkMsg("feat: x\n\nDeploy: prod\n");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("unknown Deploy trailer value: prod");
  });

  it("rejects a Deploy line that git would not read as a trailer", () => {
    const r = checkMsg("feat: x\n\nDeploy: production\n\nMore prose after it.\n");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("will NOT read as a trailer");
  });

  it('rejects "Deploy = production" (wrong separator)', () => {
    const r = checkMsg("feat: x\n\nDeploy = production\n");
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("will NOT read as a trailer");
  });

  it("ignores the subject, prose, comment lines and the verbose-mode diff", () => {
    const scissors = `# ${"-".repeat(24)} >8 ${"-".repeat(24)}`;
    const r = checkMsg(
      `deploy: bump the CLI\n\ndeploy: run it after the migration\n# Deploy: nope\n${scissors}\nDeploy: prod\n`,
    );
    expect(r.status).toBe(0);
  });
});

describe("pre-push hook", () => {
  it("announces a deploy for a trailer push to main and never blocks", () => {
    const base = commit("chore: base\n");
    const head = commit(DEPLOY_MSG);
    const r = prePush([`refs/heads/main ${head} refs/heads/main ${base}`]);
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("DEPLOYS production");
  });

  it("says CI only, with the opt-in hint, for a plain push to main", () => {
    const base = commit("chore: base\n");
    const head = commit("docs: roadmap\n");
    const r = prePush([`refs/heads/main ${head} refs/heads/main ${base}`]);
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("CI only, no deploy");
    expect(r.stderr).toContain('--trailer "Deploy: production"');
  });

  it("stays quiet for other branches and for deleting main", () => {
    const base = commit("chore: base\n");
    const head = commit(DEPLOY_MSG);
    const r = prePush([
      `refs/heads/feature ${head} refs/heads/feature ${base}`,
      `(delete) ${ZERO} refs/heads/main ${head}`,
    ]);
    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
  });
});

describe("Deploy workflow wiring", () => {
  const wf = YAML.parse(readFileSync(path.join(repoRoot, ".github/workflows/deploy.yml"), "utf8"));
  const gated = "needs.decide.outputs.deploy == 'true'";

  it("triggers on push to main and on manual runs", () => {
    expect(wf.on.push.branches).toEqual(["main"]);
    expect(wf.on).toHaveProperty("workflow_dispatch");
  });

  it("decides with the shared rule script before anything else runs", () => {
    const steps: { run?: string }[] = wf.jobs.decide.steps;
    expect(steps.some((s) => s.run?.includes("web/scripts/deploy-decision.sh range"))).toBe(true);
    expect(wf.jobs.decide.outputs.deploy).toContain("steps.rule.outputs.deploy");
  });

  it("runs the gates, and so the deploy, only when the rule says deploy", () => {
    for (const gate of ["gate-content", "gate-web"]) {
      expect(wf.jobs[gate].needs).toBe("decide");
      expect(wf.jobs[gate].if).toBe(gated);
    }
    expect(wf.jobs.deploy.needs).toEqual(["decide", "gate-content", "gate-web"]);
  });

  it("locks the deploy job, not the workflow, so a CI-only push cannot cancel a queued deploy", () => {
    expect(wf).not.toHaveProperty("concurrency");
    expect(wf.jobs.deploy.concurrency).toEqual({ group: "deploy-production", "cancel-in-progress": false });
  });
});
