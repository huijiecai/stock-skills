"""平台 API 入口：uv run uvicorn app.api.main:create_app --factory --port 8601"""
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI

from app.api.ai import router as ai_router
from app.api.auth import router as auth_router
from app.api.envelope import register_exception_handlers
from app.api.systems import router as systems_router
from app.api.uploads import router as uploads_router
from app.config import Settings
from app.infrastructure.postgres.migrations import migrate
from app.infrastructure.postgres.pool import create_app_pool


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        migrate(settings.admin_database_url, app_role_password=settings.app_role_password)
        app.state.settings = settings
        # 测试里同一 app 会被多个 TestClient 反复启动 lifespan：
        # 池不存在或已关闭则重建；只关闭本次创建的池
        existing = getattr(app.state, "app_pool", None)
        created_pool = None
        if existing is None or existing.closed:
            app.state.app_pool = create_app_pool(settings.app_database_url)
            created_pool = app.state.app_pool
        yield
        if created_pool is not None:
            created_pool.close()

    app = FastAPI(title="platform", version="0.1.0", lifespan=lifespan)

    @app.middleware("http")
    async def trace_middleware(request, call_next):
        request.state.trace_id = uuid4().hex
        response = await call_next(request)
        response.headers["X-Trace-Id"] = request.state.trace_id
        return response

    register_exception_handlers(app)
    app.include_router(auth_router)
    app.include_router(uploads_router)
    app.include_router(systems_router)
    app.include_router(ai_router)

    @app.get("/api/v1/health")
    def health():
        return {"status": "ok"}

    return app
