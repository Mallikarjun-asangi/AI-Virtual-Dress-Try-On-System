from __future__ import annotations

import io
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
from PIL import Image, ImageOps

from app.config import settings
from app.models import BoundingBox, GarmentCategory, PoseAnalysis


def normalize_image(
    image_bytes: bytes,
    output_path: Path,
    *,
    mode: str = "person",
    width: int = settings.target_width,
    height: int = settings.target_height,
) -> Path:
    """Fix EXIF orientation and normalize image to 3:4 portrait (768x1024)."""
    img = Image.open(io.BytesIO(image_bytes))
    img = ImageOps.exif_transpose(img)

    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        bg_color = (255, 255, 255) if mode == "garment" else (240, 240, 242)
        bg = Image.new("RGB", img.size, bg_color)
        rgba = img.convert("RGBA")
        bg.paste(rgba, mask=rgba.split()[-1])
        img = bg
    else:
        img = img.convert("RGB")

    if mode == "garment":
        img.thumbnail((width - 48, height - 48), Image.Resampling.LANCZOS)
        arr = np.array(img)
        border_pixels = np.concatenate(
            [arr[0, :, :], arr[-1, :, :], arr[:, 0, :], arr[:, -1, :]], axis=0
        )
        pad_color = tuple(int(c) for c in np.median(border_pixels, axis=0))
        canvas = Image.new("RGB", (width, height), pad_color)
        offset_x = (width - img.width) // 2
        offset_y = (height - img.height) // 2
        canvas.paste(img, (offset_x, offset_y))
        canvas.save(output_path, format="PNG")
    else:
        fitted = ImageOps.fit(
            img, (width, height), method=Image.Resampling.LANCZOS, centering=(0.5, 0.25)
        )
        fitted.save(output_path, format="PNG")

    return output_path


def _detect_mediapipe_landmarks(bgr: np.ndarray) -> Optional[dict[str, tuple[float, float]]]:
    """Run MediaPipe Pose estimation if installed and model is available."""
    try:
        import mediapipe as mp
    except ImportError:
        return None

    h, w = bgr.shape[:2]
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)

    # Path 1: Legacy mp.solutions.pose
    solutions = getattr(mp, "solutions", None)
    if solutions is not None and hasattr(solutions, "pose"):
        with solutions.pose.Pose(static_image_mode=True, model_complexity=1) as pose:
            res = pose.process(rgb)
            if not res.pose_landmarks:
                return None
            lm = res.pose_landmarks.landmark
            return {
                "nose": (lm[0].x * w, lm[0].y * h),
                "left_shoulder": (lm[11].x * w, lm[11].y * h),
                "right_shoulder": (lm[12].x * w, lm[12].y * h),
                "left_hip": (lm[23].x * w, lm[23].y * h),
                "right_hip": (lm[24].x * w, lm[24].y * h),
                "left_knee": (lm[25].x * w, lm[25].y * h),
                "right_knee": (lm[26].x * w, lm[26].y * h),
                "left_ankle": (lm[27].x * w, lm[27].y * h),
                "right_ankle": (lm[28].x * w, lm[28].y * h),
            }

    # Path 2: MediaPipe Tasks PoseLandmarker (if model file exists)
    model_path = settings.storage_dir / "models" / "pose_landmarker_lite.task"
    if model_path.exists() and hasattr(mp, "tasks"):
        from mediapipe.tasks import python as mp_python
        from mediapipe.tasks.python import vision

        opts = vision.PoseLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=str(model_path)),
            running_mode=vision.RunningMode.IMAGE,
        )
        with vision.PoseLandmarker.create_from_options(opts) as detector:
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            res = detector.detect(mp_img)
            if not res.pose_landmarks:
                return None
            lm = res.pose_landmarks[0]
            return {
                "nose": (lm[0].x * w, lm[0].y * h),
                "left_shoulder": (lm[11].x * w, lm[11].y * h),
                "right_shoulder": (lm[12].x * w, lm[12].y * h),
                "left_hip": (lm[23].x * w, lm[23].y * h),
                "right_hip": (lm[24].x * w, lm[24].y * h),
                "left_knee": (lm[25].x * w, lm[25].y * h),
                "right_knee": (lm[26].x * w, lm[26].y * h),
                "left_ankle": (lm[27].x * w, lm[27].y * h),
                "right_ankle": (lm[28].x * w, lm[28].y * h),
            }

    return None


def _detect_face_cascade(gray: np.ndarray) -> Optional[BoundingBox]:
    haarcascades = getattr(getattr(cv2, "data", None), "haarcascades", None)
    if not haarcascades:
        return None
    for filename in ("haarcascade_frontalface_alt2.xml", "haarcascade_frontalface_default.xml"):
        cascade_path = Path(haarcascades) / filename
        if not cascade_path.exists():
            continue
        face_cascade = cv2.CascadeClassifier(str(cascade_path))
        h, w = gray.shape[:2]
        roi = gray[: int(h * 0.48), :]
        faces = face_cascade.detectMultiScale(
            roi,
            scaleFactor=1.06,
            minNeighbors=4,
            minSize=(int(w * 0.06), int(w * 0.06)),
        )
        if len(faces) > 0:
            best = max(faces, key=lambda f: f[2] * f[3])
            return BoundingBox(x=int(best[0]), y=int(best[1]), w=int(best[2]), h=int(best[3]))
    return None


def _detect_foreground_silhouette(bgr: np.ndarray) -> tuple[Optional[BoundingBox], Optional[np.ndarray]]:
    """
    Gradient-compensated person silhouette detector.
    Interpolates left/right border colors per row so uneven studio lighting doesn't bias the mask.
    """
    h, w = bgr.shape[:2]
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB).astype(np.float32)

    # Estimate row-wise linear background gradient from left & right border strips
    left_edge = np.median(lab[:, :12, :], axis=1)   # (H, 3)
    right_edge = np.median(lab[:, -12:, :], axis=1)  # (H, 3)
    t = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :, None]
    bg_grad = left_edge[:, None, :] * (1.0 - t) + right_edge[:, None, :] * t

    dist = np.linalg.norm(lab - bg_grad, axis=2)

    # Adaptive threshold: exclude gentle background noise while preserving white shirts via edges
    edges = cv2.Canny(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY), 35, 110)
    edges_dilated = cv2.dilate(edges, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))

    fg = ((dist > 11.0) | ((dist > 5.0) & (edges_dilated > 0))).astype(np.uint8) * 255
    k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))
    k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, k_close)
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, k_open)

    # Zero out outer frame borders to avoid edge/top shadow artifacts
    fg[:, :8] = 0
    fg[:, -8:] = 0
    fg[:14, :] = 0
    fg[-8:, :] = 0

    contours, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None, None

    # Prefer the largest central contour
    def _score(c: np.ndarray) -> float:
        area = cv2.contourArea(c)
        x, y, bw, bh = cv2.boundingRect(c)
        cx_dist = abs((x + bw / 2) - w / 2) / w
        return area * (1.0 - 0.5 * cx_dist)

    best = max(contours, key=_score)
    area = cv2.contourArea(best)
    if area < (w * h * 0.06) or area > (w * h * 0.90):
        return None, None

    clean_mask = np.zeros((h, w), dtype=np.uint8)
    cv2.drawContours(clean_mask, [best], -1, 255, thickness=-1)
    x, y, bw, bh = cv2.boundingRect(best)
    return BoundingBox(x=int(x), y=int(y), w=int(bw), h=int(bh)), clean_mask


def analyze_person_pose(image_path: Path, category: GarmentCategory) -> PoseAnalysis:
    """Analyze body pose & anatomical garment boxes using MediaPipe Pose + OpenCV silhouette."""
    bgr = cv2.imread(str(image_path))
    if bgr is None:
        raise ValueError(f"Unable to read image at {image_path}")

    h, w = bgr.shape[:2]
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    landmarks = _detect_mediapipe_landmarks(bgr)
    sil_box, sil_mask = _detect_foreground_silhouette(bgr)
    face_box = _detect_face_cascade(gray)
    warnings: list[str] = []

    if landmarks is not None:
        ls_x, ls_y = landmarks["left_shoulder"]
        rs_x, rs_y = landmarks["right_shoulder"]
        lh_x, lh_y = landmarks["left_hip"]
        rh_x, rh_y = landmarks["right_hip"]
        lk_y = landmarks["left_knee"][1]
        rk_y = landmarks["right_knee"][1]
        la_y = landmarks["left_ankle"][1]
        ra_y = landmarks["right_ankle"][1]
        nose_x, nose_y = landmarks["nose"]

        shoulder_cx = (ls_x + rs_x) / 2.0
        shoulder_y = min(ls_y, rs_y)
        shoulder_span = max(abs(ls_x - rs_x), w * 0.16)
        hip_cx = (lh_x + rh_x) / 2.0
        hip_y = (lh_y + rh_y) / 2.0
        hip_span = max(abs(lh_x - rh_x), shoulder_span * 0.85)
        knee_y = (lk_y + rk_y) / 2.0
        ankle_y = (la_y + ra_y) / 2.0

        # Estimate face box from nose & shoulder span if cascade wasn't found
        if face_box is None:
            head_w = int(shoulder_span * 0.52)
            head_h = int(head_w * 1.25)
            face_box = BoundingBox(
                x=max(0, int(nose_x - head_w / 2)),
                y=max(0, int(nose_y - head_h * 0.52)),
                w=head_w,
                h=head_h,
            )

        person_box = sil_box or BoundingBox(
            x=max(0, int(shoulder_cx - shoulder_span * 0.9)),
            y=max(0, int(face_box.y - face_box.h * 0.25)),
            w=min(w, int(shoulder_span * 1.8)),
            h=min(h, int(max(ankle_y, hip_y + shoulder_span * 2.2) - max(0, face_box.y - face_box.h * 0.25))),
        )

        neck_y = int(shoulder_y - shoulder_span * 0.14)
        waist_y = int(hip_y - (hip_y - shoulder_y) * 0.16)

        if category == GarmentCategory.UPPER_BODY:
            gw = int(shoulder_span * 1.72)
            gh = int((hip_y - neck_y) * 1.12)
            gx = int(shoulder_cx - gw / 2)
            gy = max(0, neck_y)
        elif category == GarmentCategory.LOWER_BODY:
            gw = int(hip_span * 1.55)
            gh = int(max(ankle_y - waist_y, (knee_y - waist_y) * 1.85))
            gx = int(hip_cx - gw / 2)
            gy = max(0, waist_y)
        else:  # DRESSES
            gw = int(shoulder_span * 1.85)
            dress_bottom = min(h - 24, int(knee_y + (ankle_y - knee_y) * 0.55))
            gh = max(int((hip_y - neck_y) * 2.1), dress_bottom - neck_y)
            gx = int(shoulder_cx - gw / 2)
            gy = max(0, neck_y)

        gw = max(100, min(w - 16, gw))
        gh = max(120, min(h - gy, gh))
        gx = max(8, min(w - gw - 8, gx))
        garment_region = BoundingBox(x=gx, y=gy, w=gw, h=gh)

        return PoseAnalysis(
            person_detected=True,
            framing_score=0.96,
            person_box=person_box,
            garment_region=garment_region,
            face_box=face_box,
            warnings=warnings,
        )

    # Pure OpenCV silhouette + face fallback
    person_detected = sil_box is not None or face_box is not None
    if sil_box is not None:
        person_box = sil_box
    elif face_box is not None:
        cx = face_box.x + face_box.w // 2
        pw = min(w - 20, int(face_box.w * 3.8))
        person_box = BoundingBox(
            x=max(0, cx - pw // 2),
            y=max(0, face_box.y - int(face_box.h * 0.3)),
            w=pw,
            h=min(h, int(face_box.h * 8.0)),
        )
    else:
        person_box = BoundingBox(
            x=int(w * 0.22), y=int(h * 0.06), w=int(w * 0.56), h=int(h * 0.88)
        )
        warnings.append(
            "Stand centered facing the camera with clear contrast against the background."
        )

    # Measure torso centerline directly from the upper-body slice of the silhouette mask
    cx = person_box.x + person_box.w // 2
    torso_w = int(person_box.w * 0.92)
    if sil_mask is not None:
        y_sh_start = person_box.y + int(person_box.h * 0.18)
        y_sh_end = person_box.y + int(person_box.h * 0.42)
        slice_mask = sil_mask[y_sh_start:y_sh_end, :]
        xs_slice = np.where(slice_mask > 0)[1]
        if len(xs_slice) > 50:
            p5, p95 = np.percentile(xs_slice, [3, 97])
            cx = int((p5 + p95) / 2)
            torso_w = int(p95 - p5)

        # Estimate face box from the head region (top 14% of person silhouette)
        if face_box is None:
            head_slice = sil_mask[person_box.y : person_box.y + int(person_box.h * 0.15), :]
            hx = np.where(head_slice > 0)[1]
            if len(hx) > 20:
                hp5, hp95 = np.percentile(hx, [10, 90])
                hw = max(50, int(hp95 - hp5))
                face_box = BoundingBox(
                    x=int((hp5 + hp95) / 2 - hw / 2),
                    y=person_box.y + int(person_box.h * 0.01),
                    w=hw,
                    h=int(person_box.h * 0.13),
                )

    neck_y = person_box.y + int(person_box.h * 0.175)
    waist_y = person_box.y + int(person_box.h * 0.44)

    if category == GarmentCategory.UPPER_BODY:
        gw = int(torso_w * 1.10)
        gh = int(person_box.h * 0.34)
        gy = neck_y
    elif category == GarmentCategory.LOWER_BODY:
        gw = int(torso_w * 0.95)
        gh = int(person_box.h * 0.48)
        gy = waist_y
    else:  # DRESSES
        gw = int(torso_w * 1.20)
        gh = int(person_box.h * 0.68)
        gy = neck_y

    gw = max(110, min(w - 16, gw))
    gh = max(130, min(h - gy - 8, gh))
    gx = max(8, min(w - gw - 8, cx - gw // 2))
    garment_region = BoundingBox(x=int(gx), y=int(gy), w=int(gw), h=int(gh))

    score = 0.72 + (0.14 if sil_box else 0.0) + (0.10 if face_box else 0.0)
    center_offset = abs(cx - w / 2) / w
    if center_offset > 0.16:
        warnings.append("Subject is slightly off-center; centering improves fit accuracy.")
        score -= 0.12

    return PoseAnalysis(
        person_detected=person_detected,
        framing_score=round(max(0.2, min(0.96, score)), 2),
        person_box=person_box,
        garment_region=garment_region,
        face_box=face_box,
        warnings=warnings,
    )


def generate_agnostic_mask(
    image_path: Path,
    pose: PoseAnalysis,
    category: GarmentCategory,
    overlay_output_path: Path,
    binary_output_path: Optional[Path] = None,
) -> tuple[Path, Optional[Path]]:
    """Create a clothing-agnostic mask (preserving face/head) and visual preview overlay."""
    bgr = cv2.imread(str(image_path))
    h, w = bgr.shape[:2]
    mask = np.zeros((h, w), dtype=np.uint8)

    r = pose.garment_region
    cx = r.x + r.w // 2

    if category == GarmentCategory.DRESSES:
        pts = np.array(
            [
                [cx - int(r.w * 0.34), r.y],
                [cx + int(r.w * 0.34), r.y],
                [cx + int(r.w * 0.50), r.y + r.h],
                [cx - int(r.w * 0.50), r.y + r.h],
            ],
            dtype=np.int32,
        )
        cv2.fillPoly(mask, [pts], 255)
    else:
        pad_x = int(r.w * 0.06)
        cv2.rectangle(
            mask,
            (max(0, r.x + pad_x), max(0, r.y)),
            (min(w, r.x + r.w - pad_x), min(h, r.y + r.h)),
            255,
            thickness=-1,
        )

    if pose.face_box is not None:
        f = pose.face_box
        cv2.ellipse(
            mask,
            (f.x + f.w // 2, f.y + f.h // 2),
            (int(f.w * 0.72), int(f.h * 0.85)),
            0,
            0,
            360,
            0,
            thickness=-1,
        )

    mask = cv2.GaussianBlur(mask, (21, 21), 0)
    _, binary = cv2.threshold(mask, 90, 255, cv2.THRESH_BINARY)

    if binary_output_path is not None:
        cv2.imwrite(str(binary_output_path), binary)

    tint = np.zeros_like(bgr)
    tint[:, :] = (235, 110, 140)
    alpha = (mask.astype(np.float32) / 255.0) * 0.45
    blended = (
        bgr.astype(np.float32) * (1.0 - alpha[..., None]) + tint * alpha[..., None]
    ).astype(np.uint8)

    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(blended, contours, -1, (255, 180, 210), 2)

    cv2.imwrite(str(overlay_output_path), blended)
    return overlay_output_path, binary_output_path
