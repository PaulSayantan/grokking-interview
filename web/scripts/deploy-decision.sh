#!/bin/sh
# deploy-decision.sh: the ONE rule for "does this push deploy production?"
#
# Production deploys are OPT-IN. A push to main deploys only when at least one
# commit in the pushed range carries this git trailer:
#
#     Deploy: production
#
# Add it with `git commit --trailer "Deploy: production"`, or as its own line in
# the message's LAST paragraph (next to any Co-Authored-By lines, no blank line
# between them). Every other push runs CI only. The Deploy workflow's manual
# "Run workflow" button always deploys.
#
# The same file runs in two places, so your terminal and CI always agree:
#   .github/workflows/deploy.yml   the `decide` job enforces it
#   .githooks/pre-push             previews it before anything leaves your machine
#   .githooks/commit-msg           rejects a Deploy line git would not read as a trailer
#
# Usage:
#   deploy-decision.sh range <base-sha|''|000...> <head-sha>
#       Prints `deploy=true|false` and `reason=...` (GITHUB_OUTPUT format).
#       An empty or all-zero base (new branch), or a base this clone lacks
#       (force push), checks the head commit only.
#   deploy-decision.sh check-msg <commit-message-file>
#       Exit 1 if the message has a Deploy line that git would not read as the
#       trailer, or a Deploy trailer whose value is not "production".
set -eu

die() { printf 'deploy-decision: %s\n' "$*" >&2; exit 2; }

is_commit() { git rev-parse -q --verify "$1^{commit}" >/dev/null 2>&1; }

decide_range() {
  base=${1-}
  head=${2-}
  [ -n "$head" ] || die "usage: deploy-decision.sh range <base> <head>"
  is_commit "$head" || die "head '$head' is not a commit in this clone"

  note=""
  if [ -z "$base" ] || [ -z "$(printf '%s' "$base" | tr -d 0)" ]; then
    set -- -1 "$head"
    note=" (new branch: checked the head commit only)"
  elif ! is_commit "$base"; then
    set -- -1 "$head"
    note=" (previous tip ${base} is not in this clone, e.g. after a force push: checked the head commit only)"
  else
    set -- "$base..$head"
  fi

  count=$(git rev-list --count "$@")
  # One line per commit: short sha <TAB> Deploy trailer values (comma-joined) <TAB> subject.
  # Trailer keys match case-insensitively (git); values are compared lower-cased.
  hit=$(git log --format='%h%x09%(trailers:key=Deploy,valueonly,separator=%x2C)%x09%s' "$@" |
    awk -F '\t' '{
      n = split(tolower($2), v, ",")
      for (i = 1; i <= n; i++) {
        gsub(/^[ \t]+|[ \t]+$/, "", v[i])
        if (v[i] == "production") { print $1 " \"" $3 "\""; exit }
      }
    }')

  if [ -n "$hit" ]; then
    echo "deploy=true"
    echo "reason=Deploy: production trailer on $hit$note"
  else
    echo "deploy=false"
    echo "reason=no 'Deploy: production' trailer in $count commit(s)$note"
  fi
}

check_msg() {
  file=${1-}
  [ -f "$file" ] || die "usage: deploy-decision.sh check-msg <commit-message-file>"

  # What git will store: the verbose-mode diff below the scissors line and all
  # comment lines removed.
  msg=$(sed '/^# -\{24\} >8 -\{24\}$/,$d' "$file" | git stripspace --strip-comments)

  # Lines that look like a deploy directive: "Deploy: <one word>" or "Deploy = <one word>",
  # any case. The subject line is skipped (a "deploy: ..." conventional-commit title is
  # not a directive), and so is prose such as "deploy: run it after the migration".
  directives=$(printf '%s\n' "$msg" | sed 1d |
    grep -iE '^[[:space:]]*deploy[[:space:]]*[:=][[:space:]]*[^[:space:]]+[[:space:]]*$' || true)
  [ -n "$directives" ] || return 0

  trailers=$(printf '%s\n' "$msg" | git interpret-trailers --parse | grep -i '^deploy:' || true)
  if [ -z "$trailers" ]; then
    cat >&2 <<EOF
commit-msg: this message has a Deploy line that git will NOT read as a trailer,
so pushing it would NOT deploy:
$directives
Put exactly "Deploy: production" in the LAST paragraph (with any Co-Authored-By
lines, no blank line between them), or commit with:
  git commit --trailer "Deploy: production"
Delete the line if this commit should not deploy.
EOF
    return 1
  fi

  bad=$(printf '%s\n' "$trailers" | sed 's/^[^:]*:[[:space:]]*//' | grep -viE '^production[[:space:]]*$' || true)
  if [ -n "$bad" ]; then
    cat >&2 <<EOF
commit-msg: unknown Deploy trailer value: $bad
The only value is "production" (Deploy: production). Delete the trailer if this
commit should not deploy.
EOF
    return 1
  fi

  echo 'commit-msg: "Deploy: production". Pushing this commit to main deploys production once the gates pass.' >&2
}

case "${1-}" in
  range) shift; decide_range "$@" ;;
  check-msg) shift; check_msg "$@" ;;
  *) die "usage: deploy-decision.sh range <base> <head> | check-msg <file>" ;;
esac
