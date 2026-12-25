export type GarmentCategory = "upper_body" | "lower_body" | "dresses";

export interface Garment {
  id: string;
  name: string;
  brand: string;
  category: GarmentCategory;
  price: number;
  color: string;
  description: string;
  image_url: string;
  sku: string;
  is_custom: boolean;
}

export interface SampleModel {
  id: string;
  name: string;
  description: string;
  image_url: string;
}

export interface BoundingBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PoseAnalysis {
  person_detected: boolean;
  framing_score: number;
  person_box: BoundingBox;
  garment_region: BoundingBox;
  face_box?: BoundingBox | null;
  warnings: string[];
}

export interface ProviderInfo {
  id: string;
  name: string;
  engine_type: "generative_cloud" | "generative_local" | "cv_preview";
  available: boolean;
  is_active: boolean;
  description: string;
  setup_hint?: string | null;
}

export interface TryOnJob {
  job_id: string;
  status: "queued" | "processing" | "completed" | "failed";
  progress: number;
  provider: string;
  category: GarmentCategory;
  garment_id?: string | null;
  garment_name: string;
  customer_url: string;
  garment_url: string;
  result_url?: string | null;
  mask_url?: string | null;
  pose_analysis?: PoseAnalysis | null;
  cached: boolean;
  latency_ms?: number | null;
  error?: string | null;
  created_at: string;
}

export interface HealthResponse {
  status: string;
  active_provider: string;
  cuda_available: boolean;
  opencv_version: string;
  providers: ProviderInfo[];
  garment_count: number;
}
