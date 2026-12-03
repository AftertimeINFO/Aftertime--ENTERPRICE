#!/bin/sh
set -eu

mode="${1:-api}"

if [ "$mode" = "api" ]; then
  alembic upgrade head
  # 1.98.0: the energy system (demo model, participants, events) was removed - nothing is seeded any more.
  # Model packs found in $AFTERTIME_PACKS_DIR are registered and their processes imported.
  python -m app.pack_install
  exec uvicorn app.main:app --host 0.0.0.0 --port 8000
fi

if [ "$mode" = "worker" ]; then
  exec python -m app.worker
fi

exec "$@"
