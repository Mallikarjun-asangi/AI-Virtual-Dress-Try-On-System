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


CATEGORY_TO_FAL = {
    GarmentCategory.UPPER_BODY: "upper",
    GarmentCategory.LOWER_BODY: "lower",
    GarmentCategory.DRESSES: "overall",
}


class FalCatVTONProvider(VTONProvider):
    id = "fal_catvton"
    name = "CatVTON (fal.ai Cloud GPU)"
    engine_type = "generative_cloud"
    description = (
        "Photorealistic generative virtual try-on powered by CatVTON on fal.ai cloud GPUs."
    )
    setup_hint = "Set FAL_KEY in backend/.env (get a key at https://fal.ai/dashboard/keys)."

    def is_available(self) -> bool:
        return bool(settings.fal_key.strip())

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
            raise RuntimeError("FAL_KEY is not configured.")

        t0 = time.perf_counter()
        headers = {
            "Authorization": f"Key {settings.fal_key.strip()}",
            "Content-Type": "application/json",
        }
        payload = {
            "human_image_url": _file_to_data_uri(customer_image_path),
            "garment_image_url": _file_to_data_uri(garment_image_path),
            "cloth_type": CATEGORY_TO_FAL[category],
        }

        async with httpx.AsyncClient(timeout=180.0) as client:
            submit = await client.post(
                f"https://queue.fal.run/{settings.fal_model}",
                headers=headers,
                json=payload,
            )
            submit.raise_for_status()
            data = submit.json()

            status_url = data.get("status_url")
            response_url = data.get("response_url")

            if status_url and response_url:
                for _ in range(90):
                    await asyncio.sleep(2.0)
                    st = await client.get(status_url, headers=headers)
                    st.raise_for_status()
                    st_data = st.json()
                    if st_data.get("status") == "COMPLETED":
                        res = await client.get(response_url, headers=headers)
                        res.raise_for_status()
                        data = res.json()
                        break
                    if st_data.get("status") == "FAILED":
                        raise RuntimeError(f"fal.ai generation failed: {st_data}")

            image_url = (data.get("image") or {}).get("url") or (
                (data.get("images") or [{}])[0].get("url")
            )
            if not image_url:
                raise RuntimeError(f"Unexpected fal.ai response: {data}")

            img_resp = await client.get(image_url)
            img_resp.raise_for_status()
            output_path.write_bytes(img_resp.content)

        elapsed_ms = int((time.perf_counter() - t0) * 1000)
        return VTONResult(output_path=output_path, provider_id=self.id, latency_ms=elapsed_ms)
