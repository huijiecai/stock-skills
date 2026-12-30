#!/bin/bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
python_bin=$(python3 -c 'import sys;print(sys.executable)')
scratch=$(mktemp -d)
echo "Replay workspace: $scratch"
go -C "$here/../../astock" build -o "$scratch/astock" ./cmd/astock
cd "$scratch"
./astock replay-export themes 2026-09-10 2026-09-30 > themes
./astock replay-export daily 2026-05-01 2026-09-30 > daily
./astock replay-export bars 2026-09-10 2026-09-30 > bars
"$python_bin" "$here/run.py"
if [[ "${1:-}" == "--ai" ]]; then
    "$python_bin" "$here/review.py"
fi
"$python_bin" "$here/report.py"
