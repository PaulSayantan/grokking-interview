#!/usr/bin/env python3
"""Land one clarity-rewrite topic: stage, gate, merge the ledger append, report.

    /usr/bin/python3 scripts/land_topic.py --out /tmp/pilot/sd-core/01-slug \
        --domain system-design --slug fundamentals-and-framework \
        --ledger docs/continuity/system-design.core.yaml [--dry-run] [--skip-web]

Agents never touch topics/; this script is the only thing that does, and it does it in
a fixed order so every topic lands identically:

  1. sanity   final-concepts.md + final-prompts.yaml + final-ledger-append.yaml exist and
              parse; the append carries the three mandatory keys; H1 unchanged; every base
              H2 present in order (read_headings, the repo's own parser)
  2. stage    copy the two files into topics/<domain>/<slug>/
  3. gates    validate_content.py, --check-lock (additions only), rewrite_audit.py
              (HARD findings stop the landing), clarity_report.py (FLAGS printed, C13
              em-dash budget enforced), continuity_check.py after the merge
  4. merge    final-ledger-append.yaml -> the ledger, with the standard's key semantics:
              position replaces; open_cliffhanger replaces; topics appends exactly one;
              claims_established/exemptions/owed/assumed_prior_knowledge append;
              approximations_open is keyed by id (update or insert, never a bare append);
              running_example.state EXTENDS; canonical_terms merges key by key;
              known_defects_closed removes matching known_defects rows; unknown keys
              are reported and dropped
  5. report   words / minutes before and after, c12_punt_hits, c13 figures, and the exact
              `git add` line. Nothing is committed here.

Any failure before the merge restores the two staged files from git so the working tree
is left as it was found. Nothing here edits .anchors.lock or questions.yaml.
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from validate_content import read_headings  # noqa: E402

PY = sys.executable
MANDATORY = ("position", "open_cliffhanger", "topics")
APPEND_LISTS = ("claims_established", "exemptions", "owed", "assumed_prior_knowledge")
KNOWN_KEYS = set(MANDATORY) | set(APPEND_LISTS) | {
    "approximations_open", "running_example", "canonical_terms", "known_defects_closed",
    # tolerated metadata some writers add; never merged
    "slug", "domain", "schema", "pass",
}


def die(msg: str) -> None:
    print(f"\n✗ LANDING STOPPED: {msg}", file=sys.stderr)
    sys.exit(2)


def as_int(value, what: str) -> int:
    """An integer field of the append or the ledger, or a named stop."""
    try:
        return int(value)
    except (TypeError, ValueError):
        die(f"{what} is {value!r}, expected an integer")
        raise  # unreachable; keeps the type checker honest


def run(cmd: list[str], check: bool = True) -> subprocess.CompletedProcess:
    print(f"$ {' '.join(cmd)}")
    cp = subprocess.run(cmd, cwd=ROOT, text=True, capture_output=True)
    tail = (cp.stdout + cp.stderr).strip().splitlines()[-12:]
    for ln in tail:
        print("  " + ln)
    if check and cp.returncode != 0:
        die(f"`{' '.join(cmd[:3])}` exited {cp.returncode}")
    return cp


def git_show(path: str) -> str:
    cp = subprocess.run(["git", "show", f"HEAD:{path}"], cwd=ROOT, text=True, capture_output=True)
    return cp.stdout if cp.returncode == 0 else ""


def heading_pairs(text: str) -> list[tuple[int, str]]:
    tmp = ROOT / ".pi" / "land_tmp_headings.md"
    tmp.parent.mkdir(exist_ok=True)
    tmp.write_text(text, encoding="utf-8")
    try:
        return [(h.level, h.text) for h in read_headings(tmp)]
    finally:
        tmp.unlink(missing_ok=True)


def check_anchors(base: str, new: str) -> None:
    b, n = heading_pairs(base), heading_pairs(new)
    b1 = [t for l, t in b if l == 1]
    n1 = [t for l, t in n if l == 1]
    if b1 != n1:
        die(f"H1 changed: {b1} -> {n1}")
    base_h2 = [t for l, t in b if l == 2]
    new_h2 = [t for l, t in n if l == 2]
    missing = [t for t in base_h2 if t not in new_h2]
    if missing:
        die(f"base H2 missing from the rewrite: {missing}")
    pos = [new_h2.index(t) for t in base_h2]
    if pos != sorted(pos):
        die("base H2 order changed")
    added = [t for t in new_h2 if t not in base_h2]
    if added:
        print(f"  note: {len(added)} new H2 added (legal): {added}")
    print(f"✓ anchors: {len(base_h2)} base H2 intact, "
          f"{len([1 for l, _ in n if l == 3])} H3 in the rewrite")


def words(text: str) -> int:
    return len(text.split())


def merge_append(ledger: dict, app: dict, slug: str) -> dict:
    led = copy.deepcopy(ledger)
    unknown = set(app) - KNOWN_KEYS
    if unknown:
        print(f"  ! append carries unknown keys, DROPPED: {sorted(unknown)}")
    for k in MANDATORY:
        if k not in app:
            die(f"ledger append is missing mandatory key `{k}`")
    topics = app["topics"]
    if not isinstance(topics, list) or len(topics) != 1:
        die("append.topics must be a list of exactly one entry")
    t = topics[0]
    for f in ("position", "slug", "one_liner", "reading_minutes", "factlines", "adversarial_signoff"):
        if f not in t:
            die(f"append.topics[0] is missing `{f}`")
    if t["slug"] != slug:
        die(f"append.topics[0].slug is {t['slug']!r}, expected {slug!r}")
    if any(x.get("slug") == slug for x in led.get("topics") or []):
        die(f"ledger already has a topics[] row for {slug}; refusing to land twice")
    t = dict(t)
    t["commit"] = "TBD-orchestrator"
    led.setdefault("topics", []).append(t)

    led["position"] = as_int(app["position"], "append.position")
    if led["position"] != as_int(t["position"], "append.topics[0].position") + 1:
        die(f"append.position {led['position']} != topics[0].position + 1")
    led["open_cliffhanger"] = app["open_cliffhanger"]

    for k in APPEND_LISTS:
        if k in app and app[k]:
            if not isinstance(app[k], list):
                die(f"append.{k} must be a list")
            led.setdefault(k, [])
            led[k].extend(app[k])
            print(f"  merged {k}: +{len(app[k])}")

    if app.get("approximations_open"):
        live = {a.get("id"): a for a in led.setdefault("approximations_open", [])}
        for a in app["approximations_open"]:
            aid = a.get("id")
            if not aid:
                die("approximations_open entry without id")
            if aid in live:
                live[aid].update(a)
                print(f"  approximations_open: updated {aid}")
            else:
                for f in ("from", "text", "correction_owed_by"):
                    if f not in a:
                        die(f"new approximation {aid} lacks `{f}`")
                led["approximations_open"].append(a)
                print(f"  approximations_open: added {aid}")

    if app.get("running_example"):
        re_ = app["running_example"]
        cur = led.get("running_example")
        if isinstance(re_, dict) and cur and re_.get("state"):
            cur["state"] = (cur.get("state", "").rstrip() + " " + re_["state"].strip()).strip()
            print("  running_example.state extended")
        elif isinstance(re_, dict) and not cur:
            led["running_example"] = re_
            print("  running_example established")

    if app.get("canonical_terms"):
        ct = app["canonical_terms"]
        if isinstance(ct, list):
            ct = {e["canonical"]: e for e in ct if isinstance(e, dict) and "canonical" in e}
        led.setdefault("canonical_terms", {})
        for k, v in ct.items():
            if k in led["canonical_terms"]:
                print(f"  ! canonical_terms: `{k}` already defined in "
                      f"{led['canonical_terms'][k].get('defined_in')}; keeping the original")
                continue
            v = dict(v)
            v.setdefault("canonical", k)
            v.setdefault("defined_in", slug)
            v.setdefault("banned_variants", [])
            led["canonical_terms"][k] = v
        print(f"  canonical_terms: +{len(ct)} offered")

    if app.get("known_defects_closed"):
        before = len(led.get("known_defects") or [])
        closed = [str(x) for x in app["known_defects_closed"]]
        kept = []
        for d in led.get("known_defects") or []:
            note = str(d.get("note", ""))
            if any(c and (c in note or note in c) for c in closed) and slug in str(d.get("file", "")):
                print(f"  known_defects: closed `{note[:70]}`")
                continue
            kept.append(d)
        led["known_defects"] = kept
        if len(kept) == before:
            print("  ! known_defects_closed matched no live row")
    return led


class Dumper(yaml.SafeDumper):
    pass


def _str(dumper, data):
    style = ">" if len(data) > 100 else None
    return dumper.represent_scalar("tag:yaml.org,2002:str", data, style=style)


Dumper.add_representer(str, _str)


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--out", required=True)
    ap.add_argument("--domain", required=True)
    ap.add_argument("--slug", required=True)
    ap.add_argument("--ledger", required=True)
    ap.add_argument("--dry-run", action="store_true", help="stage and gate, then restore; no merge")
    ap.add_argument("--skip-web", action="store_true", help="skip npm check/test/build")
    a = ap.parse_args()

    out = Path(a.out)
    fc, fp, fl = out / "final-concepts.md", out / "final-prompts.yaml", out / "final-ledger-append.yaml"
    for f in (fc, fp, fl):
        if not f.exists():
            die(f"missing {f}")
    tdir = ROOT / "topics" / a.domain / a.slug
    rel_c = f"topics/{a.domain}/{a.slug}/concepts.md"
    rel_p = f"topics/{a.domain}/{a.slug}/prompts.yaml"
    ledger_path = ROOT / a.ledger

    new_c = fc.read_text(encoding="utf-8")
    base_c = git_show(rel_c)
    if not base_c:
        die(f"{rel_c} is not in HEAD")
    app = yaml.safe_load(fl.read_text(encoding="utf-8")) or {}
    yaml.safe_load(fp.read_text(encoding="utf-8"))
    ledger = yaml.safe_load(ledger_path.read_text(encoding="utf-8"))
    first_topic = (app.get("topics") or [{}])[0] if isinstance(app.get("topics"), list) else {}
    led_pos = as_int(ledger.get("position"), "ledger.position")
    app_pos = as_int(first_topic.get("position", -1), "append.topics[0].position")
    if led_pos != app_pos:
        die(f"ledger position {led_pos} != append topic position {app_pos}")

    print("== 1. sanity")
    check_anchors(base_c, new_c)
    print(f"  words: {words(base_c)} -> {words(new_c)} "
          f"({100 * (words(new_c) - words(base_c)) / max(words(base_c), 1):+.0f}%)")
    if words(new_c) < 0.9 * words(base_c):
        die("word count dropped more than 10% (information-loss tripwire)")
    if re.search(r"^## (What breaks next|Where this goes next)", new_c, re.M):
        die("S8 heading present")
    if "[!NOTE]" in new_c:
        die("[!NOTE] callout present")
    merged = merge_append(ledger, app, a.slug)

    print("== 2. stage")
    prior_p = (tdir / "prompts.yaml").read_text(encoding="utf-8") if (tdir / "prompts.yaml").exists() else None
    shutil.copyfile(fc, tdir / "concepts.md")
    shutil.copyfile(fp, tdir / "prompts.yaml")

    def restore() -> None:
        subprocess.run(["git", "checkout", "--", rel_c], cwd=ROOT)
        if prior_p is None:
            (tdir / "prompts.yaml").unlink(missing_ok=True)
        else:
            (tdir / "prompts.yaml").write_text(prior_p, encoding="utf-8")
        print("  (staged files restored)")

    try:
        print("== 3. gates")
        run([PY, "scripts/validate_content.py"])
        run([PY, "scripts/validate_content.py", "--check-lock"])
        cp = run([PY, "scripts/rewrite_audit.py", "--base", "HEAD", "--file", rel_c, "--no-ledger"], check=False)
        # Gate on the exit code, not on the text. rewrite_audit returns 1 only when it has a
        # HARD finding (or a ledger regression), but it ALWAYS prints a "HARD findings: N"
        # summary line — so the old `re.search(r"\bHARD\b", …)` matched "HARD findings: 0"
        # and stopped every landing, passing ones included.
        if cp.returncode != 0:
            print(cp.stdout[-2000:])
            die("rewrite_audit reports a HARD finding; read it, allowlist with a reason, or send back")
        cp = run([PY, "scripts/clarity_report.py", "--file", rel_c, "--json"], check=False)
        try:
            rec = json.loads(cp.stdout)
            rec = rec[0] if isinstance(rec, list) else rec
        except Exception:
            rec = {}
        flags = [f for f in (rec.get("flags") or []) if f]
        print(f"  clarity: {rec.get('reading_minutes')} min, prose {rec.get('prose_words')}, "
              f"c12_punt_hits={rec.get('c12_punt_hits')}, em/1k={rec.get('c13_em_dashes_per_1k')}, "
              f"banned={rec.get('c13_banned_words')}, binary={rec.get('c13_binary_contrasts')}, "
              f"adverbs={rec.get('c13_empty_adverbs')}")
        if rec.get("c13_em_dashes_per_1k", 0) > 4:
            die(f"C13 em-dash density {rec['c13_em_dashes_per_1k']}/1k > 4")
        if rec.get("c13_banned_words") or rec.get("c13_binary_contrasts") or rec.get("c13_throat_clearing"):
            print("  ! C13 ban counts are non-zero; each hit must be settled in repair-log.md "
                  "(landing continues; the report shows them)")
        if a.dry_run:
            restore()
            print("== dry run complete; nothing merged")
            return 0

        print("== 4. merge")
        ledger_path.write_text(yaml.dump(merged, Dumper=Dumper, sort_keys=False, width=110,
                                         allow_unicode=True), encoding="utf-8")
        run([PY, "scripts/continuity_check.py", "--domain", a.domain])
        if not a.skip_web:
            web = ROOT / "web"
            for cmd in (["npm", "run", "check"], ["npm", "test", "--", "--run"], ["npm", "run", "build"]):
                print(f"$ (web) {' '.join(cmd)}")
                cp = subprocess.run(cmd, cwd=web, text=True, capture_output=True)
                print("  " + "\n  ".join((cp.stdout + cp.stderr).strip().splitlines()[-4:]))
                if cp.returncode != 0:
                    die(f"web gate `{' '.join(cmd)}` failed")
    except SystemExit as e:
        if e.code not in (0, None):
            restore()
            # the ledger is only written after all pre-merge gates; if we got past the
            # merge and a web gate failed, put the ledger back too
            subprocess.run(["git", "checkout", "--", a.ledger], cwd=ROOT)
        raise

    print("== 5. report")
    print(f"  base minutes ≈ {round(words(base_c) / 230)}  →  rendered {rec.get('reading_minutes')}")
    print(f"  git add {rel_c} {rel_p} {a.ledger}")
    print(f"  git commit -m \"clarity({a.domain}): {a.slug} — topic "
          f"{merged['position'] - 1}/{len(merged['plan'])}\"")
    return 0


if __name__ == "__main__":
    sys.exit(main())
