#!/usr/bin/env bash

# Return the exact review verdict from a structured verdict line or marker.
# Rejection takes precedence when a comment contains contradictory markers.
parse_review_verdict() {
    local body="$1"
    local verdict

    verdict="$(printf '%s\n' "$body" | sed -nE \
        's/^[[:space:]]*(#{1,6}[[:space:]]*)?Verdict:[[:space:]]*(LGTM|CHANGES_REQUESTED|COMMENTS)[[:space:]]*$/\2/p' | \
        tail -n 1)"

    if [[ -n "$verdict" ]]; then
        printf '%s\n' "$verdict"
    elif printf '%s\n' "$body" | grep -qE '^[[:space:]]*🔄[[:space:]]*CHANGES_REQUESTED[[:space:]]*$'; then
        printf '%s\n' "CHANGES_REQUESTED"
    elif printf '%s\n' "$body" | grep -qE '^[[:space:]]*💬[[:space:]]*COMMENTS[[:space:]]*$'; then
        printf '%s\n' "COMMENTS"
    elif printf '%s\n' "$body" | grep -qE '^[[:space:]]*✅[[:space:]]*LGTM[[:space:]]*$'; then
        printf '%s\n' "LGTM"
    fi
}
