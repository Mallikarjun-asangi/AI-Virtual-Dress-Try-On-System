from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Literal, Optional

from app.models import GarmentCategory, PoseAnalysis


@dataclass
class VTONResult:
    output_path: Path
    provider_id: str
    latency_ms: int


class VTONProvider(ABC):
    id: str
    name: str
    engine_type: Literal["generative_cloud", "generative_local", "cv_preview"]
    description: str
    setup_hint: Optional[str] = None

    @abstractmethod
    def is_available(self) -> bool:
        """Return True if this provider has all required credentials or hardware."""

    @abstractmethod
    async def generate(
        self,
        *,
        customer_image_path: Path,
        garment_image_path: Path,
        category: GarmentCategory,
        garment_description: str,
        pose: PoseAnalysis,
        output_path: Path,
        binary_mask_path: Optional[Path] = None,
    ) -> VTONResult:
        """Run virtual try-on inference and write the resulting PNG to output_path."""
