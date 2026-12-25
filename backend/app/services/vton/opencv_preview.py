from __future__ import annotations

import asyncio
import time
from pathlib import Path
from typing import Optional

import cv2
import numpy as np

from app.models import GarmentCategory, PoseAnalysis
from app.services.vton.base import VTONProvider, VTONResult


def _extract_garment_rgba(garment_bgr: np.ndarray) -> np.ndarray:
    """Segment the garment from its studio background using border flood-fill + LAB distance."""
    h, w = garment_bgr.shape[:2]
    lab = cv2.cvtColor(garment_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)

    # Sample all 4 edges to estimate studio background color
    border = np.concatenate(
        [
            lab[0:10, :, :].reshape(-1, 3),
            lab[-10:, :, :].reshape(-1, 3),
            lab[:, 0:10, :].reshape(-1, 3),
            lab[:, -10:, :].reshape(-1, 3),
        ],
        axis=0,
    )
    bg_color = np.median(border, axis=0)
    dist = np.linalg.norm(lab - bg_color, axis=2)

    # Foreground mask where pixel differs meaningfully from studio background
    fg = (dist > 11.5).astype(np.uint8) * 255

    # Flood-fill connected background from image borders so white interiors on striped garments remain kept
    bg_seed = (dist <= 16.0).astype(np.uint8) * 255
    ff_mask = np.zeros((h + 2, w + 2), dtype=np.uint8)
    bg_connected = np.zeros((h, w), dtype=np.uint8)

    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if bg_seed[seed[1], seed[0]] > 0:
            temp = bg_seed.copy()
            ff_mask[:] = 0
            cv2.floodFill(temp, ff_mask, seed, 128)
            bg_connected[temp == 128] = 255

    alpha = cv2.bitwise_not(bg_connected)
    # Combine with distance mask for clean edges
    alpha = cv2.bitwise_or(alpha, fg)
    alpha[bg_connected == 255] = 0

    # Morphological cleanup + soft edge feathering
    k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    alpha = cv2.morphologyEx(alpha, cv2.MORPH_CLOSE, k_close)
    alpha = cv2.morphologyEx(alpha, cv2.MORPH_OPEN, k_open)

    # Keep only the largest connected component (the garment itself)
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(alpha, connectivity=8)
    if num_labels > 1:
        largest_label = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        alpha = np.where(labels == largest_label, 255, 0).astype(np.uint8)

    alpha = cv2.GaussianBlur(alpha, (5, 5), 0)

    rgba = cv2.cvtColor(garment_bgr, cv2.COLOR_BGR2BGRA)
    rgba[:, :, 3] = alpha
    return rgba


def _composite_tryon_sync(
    customer_path: Path,
    garment_path: Path,
    category: GarmentCategory,
    pose: PoseAnalysis,
    output_path: Path,
) -> None:
    customer = cv2.imread(str(customer_path))
    garment_bgr = cv2.imread(str(garment_path))
    if customer is None or garment_bgr is None:
        raise ValueError("Failed to load customer or garment image.")

    ch, cw = customer.shape[:2]
    garment_bgra = _extract_garment_rgba(garment_bgr)

    # Tightly crop garment to non-transparent bounding box
    alpha = garment_bgra[:, :, 3]
    ys, xs = np.where(alpha > 25)
    if len(xs) > 10 and len(ys) > 10:
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        garment_crop = garment_bgra[y0:y1, x0:x1]
    else:
        garment_crop = garment_bgra

    gh, gw = garment_crop.shape[:2]
    region = pose.garment_region

    # Scale garment to cover the target body region cleanly while respecting aspect ratio
    if category == GarmentCategory.DRESSES:
        target_w = int(region.w * 1.12)
        target_h = int(region.h * 1.05)
    elif category == GarmentCategory.LOWER_BODY:
        target_w = int(region.w * 1.05)
        target_h = int(region.h * 1.04)
    else:
        target_w = int(region.w * 1.14)
        target_h = int(region.h * 1.08)

    scale_w = target_w / max(gw, 1)
    scale_h = target_h / max(gh, 1)
    # Blend width & height scaling with gentle aspect constraint so garment drapes realistically
    scale = max(min(scale_w, scale_h * 1.15), min(scale_h, scale_w * 1.15))
    new_w = max(32, min(cw - 8, int(gw * scale)))
    new_h = max(32, min(ch - 8, int(gh * scale)))

    resized = cv2.resize(garment_crop, (new_w, new_h), interpolation=cv2.INTER_AREA)

    # Position centered horizontally on the detected torso/waist
    cx = region.x + region.w // 2
    paste_x = max(0, min(cw - new_w, cx - new_w // 2))
    if category == GarmentCategory.LOWER_BODY:
        paste_y = max(0, min(ch - new_h, region.y - int(new_h * 0.02)))
    else:
        paste_y = max(0, min(ch - new_h, region.y + int(new_h * 0.01)))

    # Build full-frame garment layer & alpha
    garment_layer = np.zeros_like(customer)
    alpha_layer = np.zeros((ch, cw), dtype=np.float32)

    garment_layer[paste_y : paste_y + new_h, paste_x : paste_x + new_w] = resized[:, :, :3]
    alpha_layer[paste_y : paste_y + new_h, paste_x : paste_x + new_w] = (
        resized[:, :, 3].astype(np.float32) / 255.0
    )

    # Subtle cylindrical body shading & studio lighting adaptation
    xs_grid = np.linspace(-1.0, 1.0, new_w, dtype=np.float32)
    cylindrical = 0.92 + 0.08 * np.cos(xs_grid * np.pi * 0.45)  # gentle 3D wrap shading
    shade_map = np.ones((ch, cw), dtype=np.float32)
    shade_map[paste_y : paste_y + new_h, paste_x : paste_x + new_w] = cylindrical[None, :]

    # Blend a touch of underlying person brightness variance so lighting feels cohesive
    cust_lab = cv2.cvtColor(customer, cv2.COLOR_BGR2LAB).astype(np.float32)
    garm_lab = cv2.cvtColor(garment_layer, cv2.COLOR_BGR2LAB).astype(np.float32)
    l_cust = cust_lab[:, :, 0]
    l_mean = float(np.mean(l_cust[paste_y : paste_y + new_h, paste_x : paste_x + new_w]))
    l_rel = np.clip((l_cust - l_mean) * 0.14, -12.0, 12.0)

    garm_lab[:, :, 0] = np.clip(garm_lab[:, :, 0] * shade_map + l_rel, 0, 255)
    shaded_garment = cv2.cvtColor(garm_lab.astype(np.uint8), cv2.COLOR_LAB2BGR)

    # Protect the customer's face/head from any garment overlap
    if pose.face_box is not None:
        f = pose.face_box
        face_protect = np.ones((ch, cw), dtype=np.float32)
        cv2.ellipse(
            face_protect,
            (f.x + f.w // 2, f.y + int(f.h * 0.52)),
            (int(f.w * 0.62), int(f.h * 0.72)),
            0,
            0,
            360,
            0.0,
            thickness=-1,
        )
        face_protect = cv2.GaussianBlur(face_protect, (15, 15), 0)
        alpha_layer *= face_protect

    # Add a soft realistic contact shadow slightly beneath garment edge
    shadow_alpha = cv2.GaussianBlur(alpha_layer, (21, 21), 0)
    shadow_shift = np.zeros_like(shadow_alpha)
    shadow_shift[4:, :] = shadow_alpha[:-4, :]
    contact_shadow = np.clip(shadow_shift - alpha_layer, 0.0, 1.0) * 0.22

    base_with_shadow = customer.astype(np.float32) * (1.0 - contact_shadow[..., None])
    alpha_3 = alpha_layer[..., None]
    result = shaded_garment.astype(np.float32) * alpha_3 + base_with_shadow * (1.0 - alpha_3)
    result = np.clip(result, 0, 255).astype(np.uint8)

    cv2.imwrite(str(output_path), result)


class OpenCVPreviewProvider(VTONProvider):
    id = "opencv_preview"
    name = "OpenCV Pose-Aware Preview (Local CPU)"
    engine_type = "cv_preview"
    description = (
        "Instant local CPU try-on engine using OpenCV garment segmentation, face-safe "
        "pose alignment, and 3D lighting adaptation. Works out of the box with no GPU or API key."
    )
    setup_hint = (
        "Add FAL_KEY, REPLICATE_API_TOKEN, HF_TOKEN, or an NVIDIA CUDA GPU in backend/.env "
        "to upgrade to photorealistic IDM-VTON / CatVTON diffusion generation."
    )

    def is_available(self) -> bool:
        return True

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
        t0 = time.perf_counter()
        await asyncio.to_thread(
            _composite_tryon_sync,
            customer_image_path,
            garment_image_path,
            category,
            pose,
            output_path,
        )
        elapsed_ms = int((time.perf_counter() - t0) * 1000)
        return VTONResult(output_path=output_path, provider_id=self.id, latency_ms=elapsed_ms)
