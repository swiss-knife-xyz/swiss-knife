#!/bin/bash
# Manual, isolated Laymark builds only. Cargo hashes absolute paths into
# metadata for local crates. Leave registry dependency identities intact.
set -eu
args=("$@")
case "${CARGO_CRATE_NAME:-}" in
  laymark|laymark_web)
    for i in "${!args[@]}"; do
      case "${args[i]}" in
        metadata=*) args[i]="metadata=$CARGO_CRATE_NAME" ;;
      esac
    done ;;
esac
exec "${args[@]}" --remap-path-prefix="$LAYMARK_SOURCE=/laymark" --remap-path-prefix="$CARGO_HOME=/cargo"
