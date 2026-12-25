from __future__ import annotations

from app.config import settings
from app.models import ProviderInfo
from app.services.vton.base import VTONProvider
from app.services.vton.fal_provider import FalCatVTONProvider
from app.services.vton.huggingface_provider import HuggingFaceSpaceProvider
from app.services.vton.local_catvton import LocalCatVTONProvider
from app.services.vton.opencv_preview import OpenCVPreviewProvider
from app.services.vton.replicate_provider import ReplicateIDMVTONProvider


ALL_PROVIDERS: list[VTONProvider] = [
    FalCatVTONProvider(),
    ReplicateIDMVTONProvider(),
    HuggingFaceSpaceProvider(),
    LocalCatVTONProvider(),
    OpenCVPreviewProvider(),
]

PROVIDER_MAP: dict[str, VTONProvider] = {p.id: p for p in ALL_PROVIDERS}


def resolve_provider(requested_id: str | None = None) -> VTONProvider:
    choice = (requested_id or settings.vton_provider or "auto").strip().lower()
    if choice != "auto" and choice in PROVIDER_MAP:
        provider = PROVIDER_MAP[choice]
        if provider.is_available():
            return provider

    # Auto priority: Cloud GPU -> Local GPU -> Local OpenCV Preview
    for candidate in ALL_PROVIDERS:
        if candidate.is_available():
            return candidate
    return PROVIDER_MAP["opencv_preview"]


def list_provider_info() -> list[ProviderInfo]:
    active = resolve_provider()
    return [
        ProviderInfo(
            id=p.id,
            name=p.name,
            engine_type=p.engine_type,
            available=p.is_available(),
            is_active=(p.id == active.id),
            description=p.description,
            setup_hint=p.setup_hint,
        )
        for p in ALL_PROVIDERS
    ]
