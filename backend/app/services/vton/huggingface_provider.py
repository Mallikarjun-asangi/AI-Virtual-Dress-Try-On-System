from __future__ import annotations

import asyncio
import shutil
import time
from pathlib import Path
from typing import Optional

from app.config import settings
from app.models import GarmentCategory, PoseAnalysis
from app.services.vton.base import VTONProvider, VTONResult


class HuggingFaceSpaceProvider(VTONProvider):
    id = "hf_idm_vton"
    name = "IDM-VTON (HuggingFace Space)"
    engine_type = "generative_cloud"
    description = (
        "Connects to a HuggingFace Gradio Space (default yisol/IDM-VTON) via gradio_client."
    )
    setup_hint = (
        "Install gradio_client (`pip install gradio_client`) and set HF_TOKEN in backend/.env."
    )

    def is_available(self) -> bool:
        if not settings.hf_token.strip():
            return False
        try:
            import gradio_client  # noqa: F401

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
            raise RuntimeError("Install gradio_client and configure HF_TOKEN.")

        t0 = time.perf_counter()

        def _call_space() -> None:
            from gradio_client import Client, handle_file

            client = Client(settings.hf_vton_space, hf_token=settings.hf_token.strip())
            result = client.predict(
                dict={
                    "background": handle_file(str(customer_image_path)),
                    "layers": [],
                    "composite": None,
                },
                garm_img=handle_file(str(garment_image_path)),
                garment_des=garment_description or "fashion garment",
                is_checked=True,
                is_checked_crop=False,
                denoise_steps=30,
                seed=42,
                api_name="/tryon",
            )
            generated_path = result[0] if isinstance(result, (list, tuple)) else result
            shutil.copyfile(generated_path, output_path)

        await asyncio.to_thread(_call_space)
        elapsed_ms = int((time.perf_counter() - t0) * 1000)
        return VTONResult(output_path=output_path, provider_id=self.id, latency_ms=elapsed_ms)
