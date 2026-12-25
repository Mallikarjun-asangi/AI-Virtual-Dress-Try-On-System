<img src="assets/icon.svg" width="64" height="64" alt="">

# Atelier AI — Virtual Dress Try-On System

An AI-powered Virtual Dress Try-On application and retail store kiosk built with **FastAPI**, **OpenCV**, **Next.js**, and a pluggable **IDM-VTON / CatVTON** inference architecture.

## Key Features

- **Virtual Dress Try-On Studio (`/`)**: Upload a customer photo, capture live with a webcam (including a body-framing silhouette guide & 3s countdown), or test instantly with built-in studio models.
- **Interactive Image Comparison**: Drag-to-wipe **Before / After Slider**, **Side-by-Side** comparison, and **Clothing-Agnostic Mask** inspection view.
- **Multiple Outfit Selection**: Batch-select up to 6 garments from the catalogue and compare all generated looks side by side.
- **Store Catalogue Management**: Browse tops, bottoms, and dresses or upload new store garments directly from the UI.
- **Retail Store Kiosk Mode (`/kiosk`)**: Full-screen, touch-friendly 3-step kiosk workflow with one-tap privacy wipe for customer photos.
- **Pluggable AI Try-On Engines**:
  - **OpenCV Pose-Aware Preview** *(active by default — runs locally on CPU with zero API keys)*
  - **CatVTON via fal.ai** (`FAL_KEY`)
  - **IDM-VTON via Replicate** (`REPLICATE_API_TOKEN`)
  - **IDM-VTON via HuggingFace Space** (`HF_TOKEN`)
  - **Local CatVTON CUDA GPU** (PyTorch + Diffusers on NVIDIA GPU >= 10GB VRAM)

## Quick Start

Run both backend and frontend together:

```bash
chmod +x start.sh
./start.sh
```

Or start them separately:

### 1. FastAPI Backend (`http://localhost:8000`)

```bash
cd backend
cp .env.example .env   # Optional: add FAL_KEY or REPLICATE_API_TOKEN for generative AI VTON
PYTHONPATH=. .venv/bin/uvicorn app.main:app --reload --port 8000
```

API docs are available at `http://localhost:8000/docs`.

### 2. Next.js Frontend (`http://localhost:3000`)

```bash
cd frontend
npm run dev
```

- Studio UI: `http://localhost:3000`
- Store Kiosk UI: `http://localhost:3000/kiosk`

## Upgrading to Photorealistic IDM-VTON / CatVTON

Copy `backend/.env.example` to `backend/.env` and configure any one of:

- **fal.ai CatVTON**: set `FAL_KEY=...`
- **Replicate IDM-VTON**: set `REPLICATE_API_TOKEN=...`
- **HuggingFace Space**: install `gradio_client` in `backend/.venv` and set `HF_TOKEN=...`
- **Local NVIDIA GPU**: install `torch`, `diffusers`, `transformers`, `accelerate` in `backend/.venv`

When `VTON_PROVIDER=auto`, the backend automatically activates the highest-fidelity available engine.

## Tests

```bash
cd backend
PYTHONPATH=. .venv/bin/pytest -v
```
