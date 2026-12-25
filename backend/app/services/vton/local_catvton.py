from __future__ import annotations

import asyncio
import time
from pathlib import Path
from typing import Optional

from app.config import settings
from app.models import GarmentCategory, PoseAnalysis
from app.services.vton.base import VTONProvider, VTONResult


def is_cuda_available() -> bool:
    try:
        import torch

        return bool(torch.cuda.is_available())
    except ImportError:
        return False


class LocalCatVTONProvider(VTONProvider):
    id = "local_catvton"
    name = "CatVTON (Local NVIDIA CUDA GPU)"
    engine_type = "generative_local"
    description = (
        "Self-hosted CatVTON diffusion pipeline running locally on an NVIDIA GPU (>=10GB VRAM)."
    )
    setup_hint = (
        "Requires an NVIDIA CUDA GPU + `pip install torch diffusers transformers accelerate` "
        "and CatVTON weights (zhengchong/CatVTON)."
    )

    def is_available(self) -> bool:
        if not is_cuda_available():
            return False
        try:
            import diffusers  # noqa: F401

            return True
        except ImportError:
            return False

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
        if not self.is_available():
            raise RuntimeError(
                "Local CatVTON requires an NVIDIA CUDA GPU and PyTorch/Diffusers installed."
            )

        t0 = time.perf_counter()

        def _run_local() -> None:
            import torch
            from diffusers import AutoPipelineForInpainting
            from PIL import Image

            pipe = AutoPipelineForInpainting.from_pretrained(
                settings.local_catvton_path,
                torch_dtype=torch.float16,
            ).to("cuda")

            person = Image.open(customer_image_path).convert("RGB")
            mask = (
                Image.open(binary_mask_path).convert("L")
                if binary_mask_path and binary_mask_path.exists()
                else Image.new("L", person.size, 255)
            )
            prompt = f"a realistic studio photo of a person wearing {garment_description}"
            out = pipe(
                prompt=prompt,
                image=person,
                mask_image=mask,
                num_inference_steps=30,
                guidance_scale=2.5,
            ).images[0]
            out.save(output_path, format="PNG")
            torch.cuda.empty_cache()

        await asyncio.to_thread(_run_local)
        elapsed_ms = int((time.perf_counter() - t0) * 1000)
        return VTONResult(output_path=output_path, provider_id=self.id, latency_ms=elapsed_ms)
