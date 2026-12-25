from __future__ import annotations

import hashlib
import json
import time
import uuid
from pathlib import Path
from typing import Optional

from app.config import settings
from app.models import Garment, GarmentCategory, SampleModel


DEFAULT_GARMENTS = [
    {
        "id": "g-emerald-dress",
        "name": "Emerald Silk Midi Dress",
        "brand": "Atelier Lumiere",
        "category": GarmentCategory.DRESSES.value,
        "price": 189.0,
        "color": "Emerald Green",
        "description": "Emerald green satin midi wrap dress with flutter sleeves and flowing A-line silhouette",
        "filename": "emerald-silk-dress.png",
        "sku": "AL-DR-101",
    },
    {
        "id": "g-denim-jacket",
        "name": "Classic Indigo Denim Jacket",
        "brand": "Northloom Supply",
        "category": GarmentCategory.UPPER_BODY.value,
        "price": 124.0,
        "color": "Medium Indigo",
        "description": "Classic medium-wash indigo denim trucker jacket with silver buttons and chest pockets",
        "filename": "classic-denim-jacket.png",
        "sku": "NL-UP-204",
    },
    {
        "id": "g-ivory-blazer",
        "name": "Ivory Tailored Linen Blazer",
        "brand": "Maison Solis",
        "category": GarmentCategory.UPPER_BODY.value,
        "price": 215.0,
        "color": "Ivory Cream",
        "description": "Tailored ivory cream single-breasted linen blazer with structured lapels",
        "filename": "ivory-linen-blazer.png",
        "sku": "MS-UP-310",
    },
    {
        "id": "g-velvet-gown",
        "name": "Midnight Velvet Evening Gown",
        "brand": "Atelier Lumiere",
        "category": GarmentCategory.DRESSES.value,
        "price": 340.0,
        "color": "Midnight Navy",
        "description": "Deep navy midnight velvet floor-length evening gown with draped neckline",
        "filename": "midnight-velvet-gown.png",
        "sku": "AL-DR-412",
    },
    {
        "id": "g-terracotta-trousers",
        "name": "Terracotta Pleated Trousers",
        "brand": "Studio Kova",
        "category": GarmentCategory.LOWER_BODY.value,
        "price": 138.0,
        "color": "Terracotta Rust",
        "description": "High-waisted terracotta rust tailored wide-leg pleated trousers",
        "filename": "terracotta-trousers.png",
        "sku": "SK-LW-509",
    },
    {
        "id": "g-breton-sweater",
        "name": "Breton Striped Knit Sweater",
        "brand": "Harbor & Loom",
        "category": GarmentCategory.UPPER_BODY.value,
        "price": 98.0,
        "color": "Cream / Navy",
        "description": "Crisp cream and navy horizontal striped Breton knit crewneck sweater",
        "filename": "breton-knit-sweater.png",
        "sku": "HL-UP-618",
    },
]

DEFAULT_SAMPLES = [
    {
        "id": "sample-maya",
        "name": "Maya (Studio Portrait)",
        "description": "Full-body front-facing studio look in neutral fitted basics",
        "filename": "model-maya.png",
    },
    {
        "id": "sample-arjun",
        "name": "Arjun (Studio Portrait)",
        "description": "Full-body front-facing studio look in white tee and slim trousers",
        "filename": "model-arjun.png",
    },
]


def ensure_storage_dirs() -> None:
    for d in (
        settings.storage_dir,
        settings.garments_dir,
        settings.samples_dir,
        settings.uploads_dir,
        settings.outputs_dir,
    ):
        d.mkdir(parents=True, exist_ok=True)


def _catalog_path() -> Path:
    return settings.garments_dir / "catalog.json"


def init_catalog() -> None:
    ensure_storage_dirs()
    cat_file = _catalog_path()
    if not cat_file.exists():
        cat_file.write_text(json.dumps(DEFAULT_GARMENTS, indent=2), encoding="utf-8")


def list_garments(category: Optional[GarmentCategory] = None) -> list[Garment]:
    init_catalog()
    raw = json.loads(_catalog_path().read_text(encoding="utf-8"))
    items: list[Garment] = []
    for entry in raw:
        item = Garment(
            id=entry["id"],
            name=entry["name"],
            brand=entry.get("brand", "Store Collection"),
            category=GarmentCategory(entry["category"]),
            price=float(entry.get("price", 0.0)),
            color=entry.get("color", "Assorted"),
            description=entry.get("description", entry["name"]),
            image_url=f"/media/garments/{entry['filename']}",
            sku=entry.get("sku", entry["id"].upper()),
            is_custom=bool(entry.get("is_custom", False)),
        )
        if category is None or item.category == category:
            items.append(item)
    return items


def get_garment_entry(garment_id: str) -> Optional[dict]:
    init_catalog()
    raw = json.loads(_catalog_path().read_text(encoding="utf-8"))
    for entry in raw:
        if entry["id"] == garment_id:
            return entry
    return None


def get_garment_file(garment_id: str) -> Optional[Path]:
    entry = get_garment_entry(garment_id)
    if not entry:
        return None
    path = settings.garments_dir / entry["filename"]
    return path if path.exists() else None


def add_custom_garment(
    *,
    name: str,
    brand: str,
    category: GarmentCategory,
    price: float,
    color: str,
    description: str,
    filename: str,
) -> Garment:
    init_catalog()
    raw = json.loads(_catalog_path().read_text(encoding="utf-8"))
    gid = f"g-custom-{uuid.uuid4().hex[:8]}"
    sku = f"ST-{uuid.uuid4().hex[:5].upper()}"
    entry = {
        "id": gid,
        "name": name,
        "brand": brand or "In-Store Scan",
        "category": category.value,
        "price": price,
        "color": color or "Custom",
        "description": description or name,
        "filename": filename,
        "sku": sku,
        "is_custom": True,
    }
    raw.insert(0, entry)
    _catalog_path().write_text(json.dumps(raw, indent=2), encoding="utf-8")
    return Garment(
        id=gid,
        name=entry["name"],
        brand=entry["brand"],
        category=category,
        price=price,
        color=entry["color"],
        description=entry["description"],
        image_url=f"/media/garments/{filename}",
        sku=sku,
        is_custom=True,
    )


def delete_custom_garment(garment_id: str) -> bool:
    init_catalog()
    raw = json.loads(_catalog_path().read_text(encoding="utf-8"))
    kept = []
    removed_filename: Optional[str] = None
    for entry in raw:
        if entry["id"] == garment_id:
            if not entry.get("is_custom", False):
                return False
            removed_filename = entry.get("filename")
        else:
            kept.append(entry)
    if removed_filename is None:
        return False
    _catalog_path().write_text(json.dumps(kept, indent=2), encoding="utf-8")
    target = settings.garments_dir / removed_filename
    if target.exists():
        target.unlink(missing_ok=True)
    return True


def list_sample_models() -> list[SampleModel]:
    ensure_storage_dirs()
    models: list[SampleModel] = []
    for item in DEFAULT_SAMPLES:
        path = settings.samples_dir / item["filename"]
        if path.exists():
            models.append(
                SampleModel(
                    id=item["id"],
                    name=item["name"],
                    description=item["description"],
                    image_url=f"/media/samples/{item['filename']}",
                )
            )
    return models


def get_sample_model_file(sample_id: str) -> Optional[Path]:
    for item in DEFAULT_SAMPLES:
        if item["id"] == sample_id:
            path = settings.samples_dir / item["filename"]
            return path if path.exists() else None
    return None


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()[:16]


def cleanup_expired_sessions(ttl_minutes: Optional[int] = None) -> int:
    """Privacy cleanup: remove temporary customer uploads and old outputs past TTL."""
    ensure_storage_dirs()
    minutes = ttl_minutes if ttl_minutes is not None else settings.session_ttl_minutes
    cutoff = time.time() - (minutes * 60)
    removed = 0
    for folder in (settings.uploads_dir, settings.outputs_dir):
        for file_path in folder.glob("*"):
            if file_path.is_file() and file_path.stat().st_mtime < cutoff:
                file_path.unlink(missing_ok=True)
                removed += 1
    return removed
