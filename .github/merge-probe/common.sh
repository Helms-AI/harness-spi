#!/usr/bin/env bash
set -euo pipefail
[[ $GITHUB_RUN_ID =~ ^[1-9][0-9]*$ && $GITHUB_RUN_ATTEMPT =~ ^[1-9][0-9]*$ ]]
target="chore/spi-base-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
topic="chore/spi-head-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"

create_ref() {
  local ref=$1 sha=$2
  [[ $ref == "$target" || $ref == "$topic" ]] || return 1
  gh api "${repo:?}/git/matching-refs/heads/$ref" | jq -e 'length == 0' >/dev/null || return 1
  gh api -X POST "$repo/git/refs" -f "ref=refs/heads/$ref" -f "sha=$sha" >/dev/null
}

verify_identity() {
  jq -e --arg target "$target" --arg topic "${topic:?}" --arg head "${head:?}" --arg base "${base:?}" --argjson pr "${pr:?}" '
    .number == $pr and .state == "OPEN" and .isDraft == false and .isCrossRepository == false
    and .baseRefName == $target and .baseRefOid == $base
    and .headRefName == $topic and .headRefOid == $head' >/dev/null
}

remove_ref() {
  local ref=$1 expected=$2 found
  [[ $ref == "$target" || $ref == "$topic" ]] || return 1
  found=$(gh api "${repo:?}/git/matching-refs/heads/$ref") || return 1
  [[ $(jq length <<< "$found") != 0 ]] || return 0
  jq -e --arg sha "$expected" --arg name "refs/heads/$ref" '
    length == 1 and .[0].ref == $name and .[0].object.sha == $sha' <<< "$found" >/dev/null || return 1
  gh api -X DELETE "${repo:?}/git/refs/heads/$ref" || return 1
  local delay
  for delay in 0 1 2 4 8; do
    sleep "$delay"
    if gh api "${repo:?}/git/matching-refs/heads/$ref" | jq -e 'length == 0' >/dev/null; then
      echo "Verified removal of $ref"
      return 0
    fi
  done
  echo "Could not confirm removal of $ref" >&2
  return 1
}

commit_file() {
  local parent=$1 path=$2 content=$3 tree next
  tree=$(gh api "${repo:?}/git/commits/$parent" --jq .tree.sha)
  next=$(jq -n --arg tree "$tree" --arg path "$path" --arg content "$content" '
    {base_tree:$tree, tree:[{path:$path,mode:"100644",type:"blob",content:($content+"\n")}]}' |
    gh api -X POST "${repo:?}/git/trees" --input - | jq -er .sha)
  gh api -X POST "${repo:?}/git/commits" -f "parents[]=$parent" -f "tree=$next" \
    -f "message=ci: isolated SPI merge probe $GITHUB_SHA" | jq -er .sha
}
