from __future__ import annotations

import asyncio
import base64
import time
from pathlib import Path
from typing import Optional

import httpx

from app.config import settings
from app.models import GarmentCategory, PoseAnalysis
from app.services.vton.base import VTONProvider, VTONResult


def _file_to_data_uri(path: Path) -> str:
    b64 = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:image/png;base64,{b64}"


class ReplicateIDMVTONProvider(VTONProvider):
    id = "replicate_idm_vton"
    name = "IDM-VTON (Replicate Cloud GPU)"
    engine_type = "generative_cloud"
    description = (
        "Photorealistic diffusion-based virtual try-on using IDM-VTON on Replicate."
    )
    setup_hint = (
        "Set REPLICATE_API_TOKEN in backend/.env (get a token at https://replicate.com/account/api-tokens)."
    )

    def is_available(self) -> bool:
        return bool(settings.replicate_api_token.strip())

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
            raise RuntimeError("REPLICATE_API_TOKEN is not configured.")

        t0 = time.perf_counter()
        headers = {
            "Authorization": f"Bearer {settings.replicate_api_token.strip()}",
            "Content-Type": "application/json",
        }
        payload = {
            "version": settings.replicate_model_version,
            "input": {
                "human_img": _file_to_data_uri(customer_image_path),
                "garm_img": _file_to_data_uri(garment_image_path),
                "garment_des": garment_description or "stylish fashion garment",
                "category": category.value,
                "crop": False,
                "steps": 30,
            },
        }

        async with httpx.AsyncClient(timeout=180.0) as client:
            create = await client.post(
                "https://api.replicate.com/v1/predictions",
                headers=headers,
                json=payload,
            )
            create.raise_for_status()
            pred = create.json()
            poll_url = pred["urls"]["get"]

            for _ in range(90):
                status = pred.get("status")
                if status == "succeeded":
                    break
                if status in ("failed", "canceled"):
                    raise RuntimeError(f"Replicate IDM-VTON failed: {pred.get('error')}")
                await asyncio.sleep(2.0)
                poll = await client.get(poll_url, headers=headers)
                poll.raise_for_status()
                pred = poll.json()

            output = pred.get("output")
            result_url = output[0] if isinstance(output, list) else output
            if not result_url:
                raise RuntimeError("Replicate returned empty output.")

            img_resp = await client.get(result_url)
            img_resp.raise_for_status()
            output_path.write_bytes(img_resp.content)

        elapsed_ms = int((time.perf_counter() - t0) * 1000)
        return VTONResult(output_path=output_path, provider_id=self.id, latency_ms=elapsed_ms)
