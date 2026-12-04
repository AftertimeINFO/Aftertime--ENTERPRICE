import os
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.secret_store import SecretStoreError

from app.api.routes import router
from app.api.agent import router as agent_router
from app.api.e2e import router as e2e_router
from app.api.environments import recover_interrupted_runs
from app.api.environments import router as environments_router
from app.api.block_apis import public_router as public_apis_router
from app.api.block_apis import router as block_apis_router  # 1.100.0: API (Swagger) of blocks
from app.api.issued_access import router as issued_access_router  # 1.104.0: access we issued
from app.api.model_lab import router as model_lab_router
from app.api.packs import router as packs_router
from app.api.pipelines import router as pipelines_router
from app.api.pipelines import start_monitor as start_gitlab_monitor
from app.api.packs import settings_router
from app.api.reports import router as reports_router
from app.api.stand import router as stand_router
from app.api.test_scenarios import router as test_scenarios_router
from app.api.tests import router as tests_router
from app.api.vm_files import router as vm_files_router
from app.auth import install as install_auth
from app.config import settings
from app.modules import install as install_modules
from app.plugins import install as install_plugins
from app.db import engine

# 1.106.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): the documentation of the API (/docs, /redoc, /openapi.json) is not
# published - it lists every address to an anonymous caller; AFTERTIME_API_DOCS=1 switches it on for development.
_DOCS = os.environ.get("AFTERTIME_API_DOCS", "").strip() in ("1", "true", "yes")
app = FastAPI(
    docs_url="/docs" if _DOCS else None, redoc_url="/redoc" if _DOCS else None, openapi_url="/openapi.json" if _DOCS else None,
    title="Aftertime Platform API",
    version="1.106.2",
    description="Physical world model, simulation and planning API",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# 1.67.0: the secret store (OpenBao) is down or sealed - 503 with the reason, not 500
@app.exception_handler(SecretStoreError)
def secret_store_unavailable(_request: Request, error: SecretStoreError) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": f"Сховище секретів: {error}"})


app.include_router(router)
app.include_router(model_lab_router)
app.include_router(e2e_router)
app.include_router(reports_router)
app.include_router(packs_router)
app.include_router(settings_router)
app.include_router(tests_router)
app.include_router(test_scenarios_router)
app.include_router(stand_router)
app.include_router(agent_router)
app.include_router(environments_router)
app.include_router(block_apis_router)
app.include_router(issued_access_router)
app.include_router(public_apis_router)
app.include_router(pipelines_router)
app.include_router(vm_files_router)
# 1.9.0: plugins (developer interface, docs/developer-portal.md) - core API and every plugin's router
install_plugins(app, app.version)
# 1.55.0: modules of the core switched on per contour (remote access), their routes under the contour
install_modules(app)
# 1.56.0: sign-in through Keycloak, roles and permissions of every request (app/auth)
install_auth(app)


@app.on_event("startup")
def _recover_api_runs() -> None:
    recover_interrupted_runs()
    start_gitlab_monitor()


@app.get("/health")
def health() -> dict:
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return {"status": "ok", "service": "aftertime-api", "environment": settings.environment}
