#!/usr/bin/env bash
# Run from the reviewed Harness SPI checkout with a workflow-capable GitHub CLI session.
set -euo pipefail
source_repo=Helms-AI/harness-spi
ref=$(git branch --show-current)
[[ $ref == chore/spi-auto-merge || $ref == main ]]
GITHUB_SHA=$(git rev-parse HEAD)
[[ $(gh api "repos/$source_repo/git/ref/heads/$ref" --jq .object.sha) == "$GITHUB_SHA" ]]
source .github/merge-probe/common.sh
created=()
rollback() {
  for pair in "${created[@]}"; do
    repo=${pair%:*}
    remove_ref "$target" "${pair##*:}" || echo "Inspect $repo $target" >&2
  done
}
trap rollback EXIT
for consumer in architect registry; do
  repo="repos/Helms-AI/harness-spi-$consumer"
  main=$(gh api "$repo/git/ref/heads/main" --jq .object.sha)
  yaml=$(workflow_at "$main" | adapt_filter)
  grep -Fq "branches: [$target]" <<< "$yaml"
  base=$(commit_file "$main" .github/workflows/deploy-site.yml "$yaml")
  gh api -X POST "$repo/git/refs" -f "ref=refs/heads/$target" -f "sha=$base" >/dev/null
  created+=("$repo:$base")
  echo "$repo main $main temporary base $base"
done
gh workflow run probe-spi.yml -R "$source_repo" --ref "$ref" -f test_auto_merge=true
trap - EXIT
