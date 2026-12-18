#!/usr/bin/env bash
set -euo pipefail
source .github/merge-probe/common.sh
case "$CONSUMER" in
  harness-spi-architect)
    script=updates.mts
    digest=04983090af5284ebf428f26bcbff1f82d3c75a67683a72eafbba42247d139f86 ;;
  harness-spi-registry)
    script=merge-dependency-pr.mts
    digest=f669cf18a5cb7cdb1c67568f236f5762ffc6b79c0b6afce88e24dc4d9cc3bbcf ;;
  *) exit 1 ;;
esac
repo="repos/Helms-AI/$CONSUMER"
topic="chore/spi-head-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
gh api installation/repositories | jq -e --arg name "Helms-AI/$CONSUMER" '
  .total_count == 1 and .repositories[0].full_name == $name'
tip() { gh api "$repo/git/ref/heads/$1" --jq .object.sha; }
main=$(tip main)
base=$(tip "$target")
gh api "$repo/commits/$base" | jq -e --arg main "$main" '
  [.parents[].sha] == [$main] and [.files[].filename] == [".github/workflows/deploy-site.yml"]'
expected=$(workflow_at "$main" | adapt_filter)
grep -Fq "branches: [$target]" <<< "$expected"
[[ $(workflow_at "$base") == "$expected" ]]
pr="" head="" merged=""
cleanup() {
  local failed=0
  if [[ -n $head ]]; then
    if [[ -z $pr ]]; then
      pr=$(gh api "$repo/pulls?head=Helms-AI:$topic&base=$target&state=open" |
        jq -r --arg head "$head" '.[] | select(.user.id==368353601 and .head.sha==$head) | .number') || failed=1
    fi
    if [[ -n $pr && -z $merged ]]; then
      gh api "$repo/pulls/$pr" | jq -e --arg head "$head" --arg target "$target" '
        .user.id==368353601 and .head.sha==$head and .base.ref==$target and .state=="open"' &&
        gh api -X PATCH "$repo/pulls/$pr" -f state=closed >/dev/null || failed=1
    fi
    remove_ref "$topic" "$head" || failed=1
  fi
  remove_ref "$target" "${merged:-$base}" || failed=1
  [[ $(tip main) == "$main" ]] || failed=1
  if (( failed )); then echo "::error::Inspect $target and $topic in $CONSUMER"; exit 1; fi
  echo "Cleaned up both branches. $CONSUMER main unchanged at $main" | tee -a "$GITHUB_STEP_SUMMARY"
}
trap 'cleanup' EXIT

# Load only the reviewed decision function from the consumer's original revision.
cd "$RUNNER_TEMP"
gh api "$repo/contents/scripts/$script?ref=$main" -H 'Accept: application/vnd.github.raw+json' > gate.mts
echo "$digest  gate.mts" | sha256sum -c -
if [[ $script == updates.mts ]]; then
  echo 'export { canMerge as decide };' >> gate.mts
else
  echo 'export { ready as decide };' >> gate.mts
fi
head=$(commit_file "$base" ".github/spi-merge-$GITHUB_RUN_ID.txt" "$topic")
gh api -X POST "$repo/git/refs" -f "ref=refs/heads/$topic" -f "sha=$head" >/dev/null
pr=$(gh api -X POST "$repo/pulls" -f "head=$topic" -f "base=$target" \
  -f "title=ci: isolated SPI auto-merge probe $GITHUB_RUN_ID" \
  -f "body=Temporary base and head. The App merges only after consumer checks pass, then deletes both branches." |
  jq -er 'select(.user.id == 368353601) | .number')
echo "https://github.com/Helms-AI/$CONSUMER/pull/$pr head $head base $base" | tee -a "$GITHUB_STEP_SUMMARY"
inspect() {
  GH_TOKEN="$READ_TOKEN" gh pr view "$pr" --repo "Helms-AI/$CONSUMER" \
    --json number,state,isDraft,isCrossRepository,headRefName,baseRefName,headRefOid,baseRefOid,mergeable,mergeStateStatus,reviewDecision,reviewRequests,latestReviews,statusCheckRollup > pr.json
  verify_identity < pr.json
}
pending=false
for attempt in {1..80}; do
  inspect
  result=$(env -u GH_TOKEN -u READ_TOKEN node --input-type=module -e '
    import {decide} from "./gate.mts";
    import {readFileSync} from "node:fs";
    const pr=JSON.parse(readFileSync("pr.json","utf8"));
    console.log(decide(pr,process.argv[1],process.argv[2]) ? "ready" : "blocked");
  ' "$head" "$base")
  echo "Gate $result at attempt $attempt"
  jq -r '.statusCheckRollup[]|[.workflowName,.name,.status,.conclusion,.detailsUrl]|@tsv' pr.json
  if [[ $result == ready ]]; then
    [[ $pending == true && $(tip "$target") == "$base" && $(tip "$topic") == "$head" ]]
    gh api "$repo/pulls/$pr" | jq -e --arg head "$head" --arg base "$base" --arg target "$target" '
      .user.id==368353601 and .head.sha==$head and .base.ref==$target and .base.sha==$base and .state=="open"'
    merged=$(gh api -X PUT "$repo/pulls/$pr/merge" -f merge_method=squash -f "sha=$head" |
      jq -er 'select(.merged==true) | .sha')
    [[ $merged != "$head" && $(tip "$target") == "$merged" ]]
    tree=$(gh api "$repo/git/commits/$head" --jq .tree.sha)
    gh api "$repo/git/commits/$merged" | jq -e --arg base "$base" --arg tree "$tree" '
      [.parents[].sha] == [$base] and .tree.sha == $tree'
    echo "Verified squash $merged on $target" | tee -a "$GITHUB_STEP_SUMMARY"
    trap - EXIT
    cleanup
    exit 0
  fi
  if jq -e 'any(.statusCheckRollup[]; .status=="QUEUED" or .status=="IN_PROGRESS")' pr.json; then pending=true; fi
  sleep 10
done
exit 1
