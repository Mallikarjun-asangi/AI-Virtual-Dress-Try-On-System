import type {
  Garment,
  GarmentCategory,
  HealthResponse,
  SampleModel,
  TryOnJob,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ||
  "http://localhost:8000";

export function mediaUrl(path?: string | null): string {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("blob:")) {
    return path;
  }
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      // ignore json parse error
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE_URL}/api/health`, { cache: "no-store" });
  return handleResponse<HealthResponse>(res);
}

export async function fetchGarments(category?: GarmentCategory): Promise<Garment[]> {
  const url = category
    ? `${API_BASE_URL}/api/garments?category=${encodeURIComponent(category)}`
    : `${API_BASE_URL}/api/garments`;
  const res = await fetch(url, { cache: "no-store" });
  return handleResponse<Garment[]>(res);
}

export async function fetchSamples(): Promise<SampleModel[]> {
  const res = await fetch(`${API_BASE_URL}/api/samples`, { cache: "no-store" });
  return handleResponse<SampleModel[]>(res);
}

export async function uploadCustomGarment(form: {
  name: string;
  brand: string;
  category: GarmentCategory;
  price: number;
  color: string;
  description: string;
  image: File;
}): Promise<Garment> {
  const fd = new FormData();
  fd.append("name", form.name);
  fd.append("brand", form.brand);
  fd.append("category", form.category);
  fd.append("price", String(form.price));
  fd.append("color", form.color);
  fd.append("description", form.description);
  fd.append("image", form.image);

  const res = await fetch(`${API_BASE_URL}/api/garments`, {
    method: "POST",
    body: fd,
  });
  return handleResponse<Garment>(res);
}

export async function deleteCustomGarment(garmentId: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/garments/${encodeURIComponent(garmentId)}`, {
    method: "DELETE",
  });
  await handleResponse<{ deleted: boolean }>(res);
}

export async function startTryOn(params: {
  customerFile?: File | null;
  sampleModelId?: string | null;
  garmentId?: string | null;
  garmentFile?: File | null;
  category?: GarmentCategory;
  garmentDescription?: string;
  provider?: string;
}): Promise<TryOnJob> {
  const fd = new FormData();
  if (params.customerFile) fd.append("customer_image", params.customerFile);
  else if (params.sampleModelId) fd.append("sample_model_id", params.sampleModelId);

  if (params.garmentFile) fd.append("garment_image", params.garmentFile);
  else if (params.garmentId) fd.append("garment_id", params.garmentId);

  if (params.category) fd.append("category", params.category);
  if (params.garmentDescription) fd.append("garment_description", params.garmentDescription);
  if (params.provider) fd.append("provider", params.provider);

  const res = await fetch(`${API_BASE_URL}/api/tryon`, {
    method: "POST",
    body: fd,
  });
  return handleResponse<TryOnJob>(res);
}

export async function startBatchTryOn(params: {
  garmentIds: string[];
  customerFile?: File | null;
  sampleModelId?: string | null;
  provider?: string;
}): Promise<TryOnJob[]> {
  const fd = new FormData();
  fd.append("garment_ids", params.garmentIds.join(","));
  if (params.customerFile) fd.append("customer_image", params.customerFile);
  else if (params.sampleModelId) fd.append("sample_model_id", params.sampleModelId);
  if (params.provider) fd.append("provider", params.provider);

  const res = await fetch(`${API_BASE_URL}/api/tryon/batch`, {
    method: "POST",
    body: fd,
  });
  const data = await handleResponse<{ jobs: TryOnJob[] }>(res);
  return data.jobs;
}

export async function fetchTryOnJob(jobId: string): Promise<TryOnJob> {
  const res = await fetch(`${API_BASE_URL}/api/tryon/${encodeURIComponent(jobId)}`, {
    cache: "no-store",
  });
  return handleResponse<TryOnJob>(res);
}

export async function triggerPrivacyCleanup(ttlMinutes = 0): Promise<{ removed_files: number }> {
  const res = await fetch(
    `${API_BASE_URL}/api/sessions/cleanup?ttl_minutes=${encodeURIComponent(ttlMinutes)}`,
    { method: "POST" }
  );
  return handleResponse<{ removed_files: number }>(res);
}
