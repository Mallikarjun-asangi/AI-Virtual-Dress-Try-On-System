from __future__ import annotations

import io
import time
from PIL import Image, ImageDraw
from fastapi.testclient import TestClient

from app.main import app


def _make_dummy_person_png() -> bytes:
    img = Image.new("RGB", (600, 800), (235, 236, 240))
    draw = ImageDraw.Draw(img)
    # Head
    draw.ellipse((245, 70, 355, 190), fill=(225, 190, 165))
    # Torso (white shirt)
    draw.rectangle((200, 200, 400, 460), fill=(248, 248, 250), outline=(200, 200, 205), width=2)
    # Legs
    draw.rectangle((215, 460, 290, 760), fill=(70, 80, 95))
    draw.rectangle((310, 460, 385, 760), fill=(70, 80, 95))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_dummy_garment_png() -> bytes:
    img = Image.new("RGB", (600, 800), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.polygon(
        [(200, 150), (400, 150), (460, 320), (400, 340), (380, 240), (390, 580), (210, 580), (220, 240), (200, 340), (140, 320)],
        fill=(24, 118, 92),
    )
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_health_and_catalogue():
    with TestClient(app) as client:
        resp = client.get("/api/health")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ok"
        assert data["active_provider"] == "opencv_preview"
        assert len(data["providers"]) >= 4

        garments = client.get("/api/garments")
        assert garments.status_code == 200
        assert len(garments.json()) >= 6


def test_end_to_end_custom_tryon():
    with TestClient(app) as client:
        resp = client.post(
            "/api/tryon",
            files={
                "customer_image": ("person.png", _make_dummy_person_png(), "image/png"),
                "garment_image": ("dress.png", _make_dummy_garment_png(), "image/png"),
            },
            data={"category": "dresses", "garment_description": "Emerald test dress"},
        )
        assert resp.status_code == 202
        job = resp.json()
        job_id = job["job_id"]

        # Poll until completed
        final = None
        for _ in range(30):
            r = client.get(f"/api/tryon/{job_id}")
            assert r.status_code == 200
            final = r.json()
            if final["status"] in ("completed", "failed"):
                break
            time.sleep(0.1)

        assert final is not None
        assert final["status"] == "completed", f"Job failed: {final.get('error')}"
        assert final["result_url"].startswith("/media/outputs/")
        assert final["mask_url"].startswith("/media/outputs/")

        # Verify generated result is downloadable
        img_resp = client.get(final["result_url"])
        assert img_resp.status_code == 200
        assert len(img_resp.content) > 1000


def test_batch_tryon_with_studio_samples_and_cache():
    with TestClient(app) as client:
        samples = client.get("/api/samples").json()
        assert len(samples) >= 2

        resp = client.post(
            "/api/tryon/batch",
            data={
                "sample_model_id": "sample-maya",
                "garment_ids": "g-emerald-dress,g-denim-jacket",
            },
        )
        assert resp.status_code == 202
        jobs = resp.json()["jobs"]
        assert len(jobs) == 2

        for j in jobs:
            final = None
            for _ in range(40):
                r = client.get(f"/api/tryon/{j['job_id']}")
                assert r.status_code == 200
                final = r.json()
                if final["status"] in ("completed", "failed"):
                    break
                time.sleep(0.1)
            assert final is not None
            assert final["status"] == "completed", f"Batch job failed: {final.get('error')}"
            assert final["pose_analysis"]["person_detected"] is True
            assert final["result_url"] is not None


def test_custom_garment_upload_and_delete():
    with TestClient(app) as client:
        create = client.post(
            "/api/garments",
            data={
                "name": "Test Studio Tunic",
                "brand": "Test Brand",
                "category": "upper_body",
                "price": "89",
                "color": "Teal",
                "description": "Teal linen tunic",
            },
            files={"image": ("tunic.png", _make_dummy_garment_png(), "image/png")},
        )
        assert create.status_code == 201
        created = create.json()
        assert created["is_custom"] is True

        delete = client.delete(f"/api/garments/{created['id']}")
        assert delete.status_code == 200
        assert delete.json()["deleted"] is True

