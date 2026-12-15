#!/bin/sh
# Installs this repo's git hooks (.githooks/) by writing small wrappers into
# .git/hooks that run the tracked copies of whichever worktree you are in.
#
# Deliberately NOT `git config core.hooksPath .githooks`: on Amazon machines the
# system gitconfig points core.hooksPath at Code Defender's hooks, which run first
# and then chain to .git/hooks. Overriding hooksPath would switch Code Defender
# off for this repo.
#
# Re-running is safe; an existing hook that this script did not write is left alone.
set -eu

common=$(CDPATH='' cd -- "$(git rev-parse --git-common-dir)" && pwd)
hooks="$common/hooks"
mkdir -p "$hooks"
marker="managed-by: .githooks/install.sh"

for name in commit-msg pre-push; do
  target="$hooks/$name"
  if [ -e "$target" ] && ! grep -q "$marker" "$target"; then
    echo "skipped $name: $target exists and was not written by this script; merge it by hand" >&2
    continue
  fi
  cat > "$target" <<EOF
#!/bin/sh
# $marker
# Runs .githooks/$name from the current worktree; edit that file, not this one.
top=\$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
[ -f "\$top/.githooks/$name" ] || exit 0
exec sh "\$top/.githooks/$name" "\$@"
EOF
  chmod +x "$target"
  echo "installed $name -> .githooks/$name"
done

hooks_path=$(git config --get core.hooksPath || true)
case "$hooks_path" in
  "" | *git-defender*) ;;
  *) echo "warning: core.hooksPath is '$hooks_path', so git will not run .git/hooks; these hooks stay inactive" >&2 ;;
esac
