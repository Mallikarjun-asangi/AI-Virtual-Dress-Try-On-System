from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, Query, UploadFile

from app.config import settings
from app.models import Garment, GarmentCategory, SampleModel
from app.services.preprocess import normalize_image
from app.services.storage import (
    add_custom_garment,
    delete_custom_garment,
    list_garments,
    list_sample_models,
)

router = APIRouter(prefix="/api", tags=["catalogue"])


@router.get("/garments", response_model=list[Garment])
async def get_garments(
    category: Optional[GarmentCategory] = Query(default=None),
) -> list[Garment]:
    return list_garments(category=category)


@router.post("/garments", response_model=Garment, status_code=201)
async def create_garment(
    name: str = Form(...),
    category: GarmentCategory = Form(...),
    brand: str = Form("In-Store Scan"),
    price: float = Form(0.0),
    color: str = Form("Assorted"),
    description: str = Form(""),
    image: UploadFile = File(...),
) -> Garment:
    raw_bytes = await image.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded garment image is empty.")

    filename = f"custom-{uuid.uuid4().hex[:10]}.png"
    dst = settings.garments_dir / filename
    try:
        normalize_image(raw_bytes, dst, mode="garment")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid image file: {exc}") from exc

    return add_custom_garment(
        name=name.strip(),
        brand=brand.strip(),
        category=category,
        price=price,
        color=color.strip(),
        description=(description or name).strip(),
        filename=filename,
    )


@router.delete("/garments/{garment_id}")
async def remove_garment(garment_id: str) -> dict[str, bool]:
    deleted = delete_custom_garment(garment_id)
    if not deleted:
        raise HTTPException(
            status_code=404,
            detail="Garment not found or built-in catalogue items cannot be deleted.",
        )
    return {"deleted": True}


@router.get("/samples", response_model=list[SampleModel])
async def get_samples() -> list[SampleModel]:
    return list_sample_models()
