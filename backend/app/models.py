from datetime import datetime
from enum import Enum
from typing import Literal, Optional
from pydantic import BaseModel, Field


class GarmentCategory(str, Enum):
    UPPER_BODY = "upper_body"
    LOWER_BODY = "lower_body"
    DRESSES = "dresses"


class Garment(BaseModel):
    id: str
    name: str
    brand: str
    category: GarmentCategory
    price: float
    color: str
    description: str
    image_url: str
    sku: str
    is_custom: bool = False


class SampleModel(BaseModel):
    id: str
    name: str
    description: str
    image_url: str


class BoundingBox(BaseModel):
    x: int
    y: int
    w: int
    h: int


class PoseAnalysis(BaseModel):
    person_detected: bool
    framing_score: float = Field(ge=0.0, le=1.0)
    person_box: BoundingBox
    garment_region: BoundingBox
    face_box: Optional[BoundingBox] = None
    warnings: list[str] = Field(default_factory=list)


class ProviderInfo(BaseModel):
    id: str
    name: str
    engine_type: Literal["generative_cloud", "generative_local", "cv_preview"]
    available: bool
    is_active: bool
    description: str
    setup_hint: Optional[str] = None


class TryOnJob(BaseModel):
    job_id: str
    status: Literal["queued", "processing", "completed", "failed"]
    progress: int = Field(default=0, ge=0, le=100)
    provider: str
    category: GarmentCategory
    garment_id: Optional[str] = None
    garment_name: str
    customer_url: str
    garment_url: str
    result_url: Optional[str] = None
    mask_url: Optional[str] = None
    pose_analysis: Optional[PoseAnalysis] = None
    cached: bool = False
    latency_ms: Optional[int] = None
    error: Optional[str] = None
    created_at: datetime


class BatchTryOnResponse(BaseModel):
    jobs: list[TryOnJob]


class HealthResponse(BaseModel):
    status: str
    active_provider: str
    cuda_available: bool
    opencv_version: str
    providers: list[ProviderInfo]
    garment_count: int
