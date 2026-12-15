#!/usr/bin/env sh
# Run the same release gate as CI locally (useful when hosted CI is unavailable).
# Expects frontend dependencies to be installed (`cd frontend && npm ci`).
set -eu

cd "$(dirname "$0")/.."

python3 -m pytest -q tests
(cd frontend && npm test)
python3 native/build.py --check
python3 packaging/bundle.py --check
