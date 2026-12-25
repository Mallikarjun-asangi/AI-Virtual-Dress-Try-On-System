from __future__ import annotations

import asyncio
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, UploadFile

from app.config import settings
from app.models import BatchTryOnResponse, GarmentCategory, TryOnJob
from app.services.preprocess import (
    analyze_person_pose,
    generate_agnostic_mask,
    normalize_image,
)
from app.services.storage import (
    cleanup_expired_sessions,
    get_garment_entry,
    get_garment_file,
    get_sample_model_file,
    sha256_file,
)
from app.services.vton.registry import resolve_provider

router = APIRouter(prefix="/api", tags=["tryon"])

# In-memory job store (fast for MVP; swap to Redis for multi-worker deployments)
JOBS: dict[str, TryOnJob] = {}


async def _prepare_customer_image(
    customer_image: Optional[UploadFile],
    sample_model_id: Optional[str],
) -> tuple[Path, str]:
    job_prefix = uuid.uuid4().hex[:10]
    customer_filename = f"customer-{job_prefix}.png"
    customer_path = settings.uploads_dir / customer_filename

    if customer_image is not None:
        raw = await customer_image.read()
        if not raw:
            raise HTTPException(status_code=400, detail="Customer image is empty.")
        try:
            await asyncio.to_thread(normalize_image, raw, customer_path, mode="person")
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid customer image: {exc}") from exc
    elif sample_model_id:
        sample_path = get_sample_model_file(sample_model_id)
        if not sample_path:
            raise HTTPException(status_code=404, detail=f"Sample model '{sample_model_id}' not found.")
        await asyncio.to_thread(
            normalize_image, sample_path.read_bytes(), customer_path, mode="person"
        )
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide either customer_image upload or sample_model_id.",
        )

    return customer_path, f"/media/uploads/{customer_filename}"


async def _run_tryon_job(
    job_id: str,
    customer_path: Path,
    garment_path: Path,
    category: GarmentCategory,
    garment_description: str,
    provider_id: Optional[str],
) -> None:
    job = JOBS[job_id]
    try:
        job.status = "processing"
        job.progress = 20

        pose = await asyncio.to_thread(analyze_person_pose, customer_path, category)
        job.pose_analysis = pose
        job.progress = 45

        mask_overlay_name = f"mask-{job_id}.png"
        mask_binary_name = f"mask-bin-{job_id}.png"
        mask_overlay_path = settings.outputs_dir / mask_overlay_name
        mask_binary_path = settings.outputs_dir / mask_binary_name

        await asyncio.to_thread(
            generate_agnostic_mask,
            customer_path,
            pose,
            category,
            mask_overlay_path,
            mask_binary_path,
        )
        job.mask_url = f"/media/outputs/{mask_overlay_name}"
        job.progress = 65

        provider = resolve_provider(provider_id)
        job.provider = provider.id

        # Check content-addressed cache to make repeated outfit switches instant
        cache_key = (
            f"cache-{sha256_file(customer_path)}-{sha256_file(garment_path)}"
            f"-{category.value}-{provider.id}.png"
        )
        cache_path = settings.outputs_dir / cache_key
        output_filename = f"result-{job_id}.png"
        output_path = settings.outputs_dir / output_filename

        if cache_path.exists():
            shutil.copyfile(cache_path, output_path)
            job.cached = True
            job.latency_ms = 5
        else:
            result = await provider.generate(
                customer_image_path=customer_path,
                garment_image_path=garment_path,
                category=category,
                garment_description=garment_description,
                pose=pose,
                output_path=output_path,
                binary_mask_path=mask_binary_path,
            )
            shutil.copyfile(output_path, cache_path)
            job.latency_ms = result.latency_ms

        job.result_url = f"/media/outputs/{output_filename}"
        job.progress = 100
        job.status = "completed"
    except Exception as exc:
        job.status = "failed"
        job.error = str(exc)


@router.post("/tryon", response_model=TryOnJob, status_code=202)
async def create_tryon(
    background_tasks: BackgroundTasks,
    customer_image: Optional[UploadFile] = File(default=None),
    sample_model_id: Optional[str] = Form(default=None),
    garment_id: Optional[str] = Form(default=None),
    garment_image: Optional[UploadFile] = File(default=None),
    category: Optional[GarmentCategory] = Form(default=None),
    garment_description: Optional[str] = Form(default=None),
    provider: Optional[str] = Form(default=None),
) -> TryOnJob:
    customer_path, customer_url = await _prepare_customer_image(customer_image, sample_model_id)

    resolved_category = category or GarmentCategory.UPPER_BODY
    garment_name = garment_description or "Custom Garment"
    resolved_garment_id = garment_id

    if garment_image is not None:
        raw_g = await garment_image.read()
        if not raw_g:
            raise HTTPException(status_code=400, detail="Garment image is empty.")
        g_name = f"garment-{uuid.uuid4().hex[:10]}.png"
        garment_path = settings.uploads_dir / g_name
        await asyncio.to_thread(normalize_image, raw_g, garment_path, mode="garment")
        garment_url = f"/media/uploads/{g_name}"
    elif garment_id:
        entry = get_garment_entry(garment_id)
        g_file = get_garment_file(garment_id)
        if not entry or not g_file:
            raise HTTPException(status_code=404, detail=f"Garment '{garment_id}' not found.")
        garment_path = g_file
        garment_url = f"/media/garments/{entry['filename']}"
        garment_name = entry["name"]
        resolved_category = category or GarmentCategory(entry["category"])
        garment_description = garment_description or entry.get("description", garment_name)
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide either garment_id from catalogue or garment_image upload.",
        )

    active_provider = resolve_provider(provider)
    job_id = uuid.uuid4().hex[:12]
    job = TryOnJob(
        job_id=job_id,
        status="queued",
        progress=5,
        provider=active_provider.id,
        category=resolved_category,
        garment_id=resolved_garment_id,
        garment_name=garment_name,
        customer_url=customer_url,
        garment_url=garment_url,
        created_at=datetime.now(timezone.utc),
    )
    JOBS[job_id] = job

    background_tasks.add_task(
        _run_tryon_job,
        job_id,
        customer_path,
        garment_path,
        resolved_category,
        garment_description or garment_name,
        provider,
    )
    return job


@router.post("/tryon/batch", response_model=BatchTryOnResponse, status_code=202)
async def create_batch_tryon(
    background_tasks: BackgroundTasks,
    garment_ids: str = Form(..., description="Comma-separated garment IDs"),
    customer_image: Optional[UploadFile] = File(default=None),
    sample_model_id: Optional[str] = Form(default=None),
    provider: Optional[str] = Form(default=None),
) -> BatchTryOnResponse:
    ids = [gid.strip() for gid in garment_ids.split(",") if gid.strip()]
    if not ids:
        raise HTTPException(status_code=400, detail="Provide at least one garment_id.")
    if len(ids) > 6:
        raise HTTPException(status_code=400, detail="Batch try-on supports up to 6 garments at once.")

    customer_path, customer_url = await _prepare_customer_image(customer_image, sample_model_id)
    active_provider = resolve_provider(provider)

    created_jobs: list[TryOnJob] = []
    for gid in ids:
        entry = get_garment_entry(gid)
        g_file = get_garment_file(gid)
        if not entry or not g_file:
            continue

        cat = GarmentCategory(entry["category"])
        job_id = uuid.uuid4().hex[:12]
        job = TryOnJob(
            job_id=job_id,
            status="queued",
            progress=5,
            provider=active_provider.id,
            category=cat,
            garment_id=gid,
            garment_name=entry["name"],
            customer_url=customer_url,
            garment_url=f"/media/garments/{entry['filename']}",
            created_at=datetime.now(timezone.utc),
        )
        JOBS[job_id] = job
        created_jobs.append(job)

        background_tasks.add_task(
            _run_tryon_job,
            job_id,
            customer_path,
            g_file,
            cat,
            entry.get("description", entry["name"]),
            provider,
        )

    if not created_jobs:
        raise HTTPException(status_code=404, detail="None of the requested garments were found.")

    return BatchTryOnResponse(jobs=created_jobs)


@router.get("/tryon/{job_id}", response_model=TryOnJob)
async def get_tryon_job(job_id: str) -> TryOnJob:
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Try-on job not found.")
    return job


@router.get("/tryon", response_model=list[TryOnJob])
async def list_tryon_jobs() -> list[TryOnJob]:
    return sorted(JOBS.values(), key=lambda j: j.created_at, reverse=True)[:30]


@router.post("/sessions/cleanup")
async def trigger_session_cleanup(ttl_minutes: Optional[int] = None) -> dict[str, int]:
    removed = cleanup_expired_sessions(ttl_minutes=ttl_minutes)
    return {"removed_files": removed}
