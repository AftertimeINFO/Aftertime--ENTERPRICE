.PHONY: up down build logs test sync reset export-models check-models security

up:
	docker compose up --build -d

down:
	docker compose down

build:
	docker compose build

logs:
	docker compose logs -f api worker frontend

test:
	docker compose run --rm api python -m pytest

sync:
	docker compose exec api python -m app.sync_cli --source chebi --external-id 16134

reset:
	docker compose down -v

export-models:
	python tools/models.py export

check-models:
	python tools/models.py check

# 1.106.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): before every release - security tests, dependency audits, a check of the
# running stand (docs/security.md). Fails on any open endpoint, missing header, published port or vulnerable dependency.
security:
	docker compose run --rm --no-deps -v ./:/platform:ro -e AFTERTIME_PLATFORM_DIR=/platform api python -m pytest -q tests/test_security.py tests/test_auth.py
	docker compose run --rm --no-deps api sh -c "pip install -q pip-audit >/dev/null && pip-audit --progress-spinner off"
	cd frontend && npm audit --omit=dev --audit-level=high
	python tools/security-check.py --url http://localhost:8083 --skip-ports
