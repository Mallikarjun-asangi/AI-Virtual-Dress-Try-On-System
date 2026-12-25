from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

import cv2
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.models import HealthResponse, ProviderInfo
from app.routes.garments import router as garments_router
from app.routes.tryon import router as tryon_router
from app.services.storage import (
    cleanup_expired_sessions,
    ensure_storage_dirs,
    init_catalog,
    list_garments,
)
from app.services.vton.local_catvton import is_cuda_available
from app.services.vton.registry import list_provider_info, resolve_provider


async def _periodic_privacy_cleanup() -> None:
    while True:
        await asyncio.sleep(600)
        cleanup_expired_sessions()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_storage_dirs()
    init_catalog()
    cleanup_task = asyncio.create_task(_periodic_privacy_cleanup())
    try:
        yield
    finally:
        cleanup_task.cancel()


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Virtual Dress Try-On API with OpenCV preprocessing and pluggable IDM-VTON / CatVTON inference.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ensure_storage_dirs()
app.mount("/media", StaticFiles(directory=str(settings.storage_dir)), name="media")

app.include_router(garments_router)
app.include_router(tryon_router)


@app.get("/api/health", response_model=HealthResponse, tags=["system"])
async def health() -> HealthResponse:
    active = resolve_provider()
    return HealthResponse(
        status="ok",
        active_provider=active.id,
        cuda_available=is_cuda_available(),
        opencv_version=cv2.__version__,
        providers=list_provider_info(),
        garment_count=len(list_garments()),
    )


@app.get("/api/providers", response_model=list[ProviderInfo], tags=["system"])
async def get_providers() -> list[ProviderInfo]:
    return list_provider_info()
