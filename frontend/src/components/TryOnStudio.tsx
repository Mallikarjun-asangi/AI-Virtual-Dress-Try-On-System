"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  Download,
  Layers,
  Loader2,
  MonitorSmartphone,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import {
  deleteCustomGarment,
  fetchGarments,
  fetchHealth,
  fetchSamples,
  fetchTryOnJob,
  mediaUrl,
  startBatchTryOn,
  startTryOn,
} from "@/lib/api";
import type {
  Garment,
  GarmentCategory,
  HealthResponse,
  SampleModel,
  TryOnJob,
} from "@/lib/types";
import { CameraCaptureModal } from "./CameraCaptureModal";
import { CompareSlider } from "./CompareSlider";
import { EngineStatusModal } from "./EngineStatusModal";
import { UploadGarmentModal } from "./UploadGarmentModal";

const CATEGORY_LABELS: Record<"all" | GarmentCategory, string> = {
  all: "All Outfits",
  upper_body: "Tops & Jackets",
  lower_body: "Bottoms",
  dresses: "Dresses",
};

export function TryOnStudio() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [garments, setGarments] = useState<Garment[]>([]);
  const [samples, setSamples] = useState<SampleModel[]>([]);
  const [backendError, setBackendError] = useState<string | null>(null);

  // Customer photo state (either uploaded/captured File or sample model ID)
  const [customerFile, setCustomerFile] = useState<File | null>(null);
  const [customerPreviewUrl, setCustomerPreviewUrl] = useState<string>("");
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(null);

  // Catalogue filter & multi-outfit selection
  const [categoryFilter, setCategoryFilter] = useState<"all" | GarmentCategory>("all");
  const [selectedGarmentIds, setSelectedGarmentIds] = useState<string[]>([]);

  // Try-on jobs / lookbook history
  const [jobs, setJobs] = useState<TryOnJob[]>([]);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [compareGridOpen, setCompareGridOpen] = useState(false);

  // Modals & settings
  const [cameraOpen, setCameraOpen] = useState(false);
  const [uploadGarmentOpen, setUploadGarmentOpen] = useState(false);
  const [engineModalOpen, setEngineModalOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<string>("auto");
  const [actionError, setActionError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadInitialData = useCallback(async () => {
    try {
      setBackendError(null);
      const [h, g, s] = await Promise.all([
        fetchHealth(),
        fetchGarments(),
        fetchSamples(),
      ]);
      setHealth(h);
      setGarments(g);
      setSamples(s);
      if (s.length > 0) {
        setSelectedSampleId((prev) => prev ?? s[0].id);
      }
    } catch (err) {
      setBackendError(
        err instanceof Error
          ? err.message
          : "Cannot reach FastAPI backend on http://localhost:8000"
      );
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  // Poll any active queued/processing jobs
  const pendingJobIds = useMemo(
    () =>
      jobs
        .filter((j) => j.status === "queued" || j.status === "processing")
        .map((j) => j.job_id),
    [jobs]
  );

  useEffect(() => {
    if (pendingJobIds.length === 0) return;

    const timer = setInterval(async () => {
      try {
        const updated = await Promise.all(
          pendingJobIds.map((id) => fetchTryOnJob(id))
        );
        const byId = new Map(updated.map((u) => [u.job_id, u]));
        setJobs((prev) => prev.map((j) => byId.get(j.job_id) ?? j));
      } catch {
        // ignore transient poll errors
      }
    }, 500);

    return () => clearInterval(timer);
  }, [pendingJobIds]);

  const activeCustomerSrc = useMemo(() => {
    if (customerFile && customerPreviewUrl) return customerPreviewUrl;
    const found = samples.find((s) => s.id === selectedSampleId);
    return found ? mediaUrl(found.image_url) : "";
  }, [customerFile, customerPreviewUrl, samples, selectedSampleId]);

  const activeJob = useMemo(
    () => jobs.find((j) => j.job_id === activeJobId) ?? jobs[0] ?? null,
    [jobs, activeJobId]
  );

  const completedJobs = useMemo(
    () => jobs.filter((j) => j.status === "completed" && j.result_url),
    [jobs]
  );

  const filteredGarments = useMemo(() => {
    if (categoryFilter === "all") return garments;
    return garments.filter((g) => g.category === categoryFilter);
  }, [garments, categoryFilter]);

  const handleSelectCustomerFile = (file: File) => {
    if (customerPreviewUrl) URL.revokeObjectURL(customerPreviewUrl);
    setCustomerFile(file);
    setCustomerPreviewUrl(URL.createObjectURL(file));
    setSelectedSampleId(null);
    setActionError(null);
  };

  const handleSelectSample = (sampleId: string) => {
    if (customerPreviewUrl) URL.revokeObjectURL(customerPreviewUrl);
    setCustomerFile(null);
    setCustomerPreviewUrl("");
    setSelectedSampleId(sampleId);
    setActionError(null);
  };

  const handleTrySingle = async (garment: Garment) => {
    if (!customerFile && !selectedSampleId) {
      setActionError("Please upload or capture a customer photo first.");
      return;
    }
    setActionError(null);
    try {
      const job = await startTryOn({
        customerFile,
        sampleModelId: selectedSampleId,
        garmentId: garment.id,
        category: garment.category,
        garmentDescription: garment.description,
        provider: selectedProvider === "auto" ? undefined : selectedProvider,
      });
      setJobs((prev) => [job, ...prev]);
      setActiveJobId(job.job_id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Try-on failed");
    }
  };

  const handleTrySelectedBatch = async () => {
    if (selectedGarmentIds.length === 0) return;
    if (!customerFile && !selectedSampleId) {
      setActionError("Please upload or capture a customer photo first.");
      return;
    }
    setActionError(null);
    try {
      const newJobs = await startBatchTryOn({
        garmentIds: selectedGarmentIds,
        customerFile,
        sampleModelId: selectedSampleId,
        provider: selectedProvider === "auto" ? undefined : selectedProvider,
      });
      setJobs((prev) => [...newJobs, ...prev]);
      if (newJobs[0]) setActiveJobId(newJobs[0].job_id);
      setSelectedGarmentIds([]);
      setCompareGridOpen(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Batch try-on failed");
    }
  };

  const toggleSelectGarment = (id: string) => {
    setSelectedGarmentIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : prev.length < 6
        ? [...prev, id]
        : prev
    );
  };

  const handleDeleteGarment = async (id: string) => {
    try {
      await deleteCustomGarment(id);
      setGarments((prev) => prev.filter((g) => g.id !== id));
      setSelectedGarmentIds((prev) => prev.filter((x) => x !== id));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const activeProviderMeta = health?.providers.find(
    (p) =>
      p.id ===
      (selectedProvider === "auto" ? health.active_provider : selectedProvider)
  );

  return (
    <div className="min-h-screen bg-[#faf8f5] text-[#171615]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#e7e2da] bg-[#faf8f5]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#171615] text-white shadow-sm">
              <Sparkles className="h-5 w-5 text-teal-300" />
            </div>
            <div>
              <h1 className="font-serif-display text-xl font-bold tracking-tight">
                Atelier AI
              </h1>
              <p className="text-[11px] font-medium uppercase tracking-widest text-[#6c6760]">
                Virtual Dress Try-On Studio
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => setEngineModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-[#e7e2da] bg-white px-3.5 py-2 text-xs font-medium text-[#171615] shadow-xs transition hover:border-teal-600"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  health ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              {activeProviderMeta?.name ?? "Connecting to AI API..."}
            </button>

            <button
              onClick={() => setUploadGarmentOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e2da] bg-white px-3.5 py-2 text-xs font-semibold text-[#171615] transition hover:bg-[#f2eee7]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Garment
            </button>

            <Link
              href="/kiosk"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#171615] px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800"
            >
              <MonitorSmartphone className="h-3.5 w-3.5" />
              Store Kiosk Mode
            </Link>
          </div>
        </div>
      </header>

      {backendError && (
        <div className="mx-auto mt-4 max-w-[1440px] px-4 sm:px-6">
          <div className="flex items-center justify-between rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {backendError} — Make sure FastAPI is running on port 8000.
            </span>
            <button
              onClick={loadInitialData}
              className="rounded-full bg-amber-900 px-3 py-1 font-semibold text-white"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div className="mx-auto mt-4 max-w-[1440px] px-4 sm:px-6">
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
            {actionError}
          </div>
        </div>
      )}

      {/* Main 3-Column Studio Layout */}
      <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Customer Photo Input & Pose Feedback */}
        <section className="space-y-4 lg:col-span-3">
          <div className="rounded-3xl border border-[#e7e2da] bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">1. Customer Photo</h2>
              <span className="inline-flex items-center gap-1 text-[11px] text-teal-700">
                <ShieldCheck className="h-3.5 w-3.5" /> Auto-expires
              </span>
            </div>

            {/* Active Customer Portrait Preview */}
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-[#e7e2da] bg-[#f1eee8]">
              {activeCustomerSrc ? (
                <img
                  src={activeCustomerSrc}
                  alt="Customer portrait"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs text-[#6c6760]">
                  <Upload className="mb-2 h-7 w-7 text-teal-700" />
                  Upload or capture a standing front-facing photo
                </div>
              )}
            </div>

            {/* Upload / Camera Controls */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e7e2da] bg-[#faf8f5] px-3 py-2.5 text-xs font-semibold text-[#171615] transition hover:border-teal-600"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Photo
              </button>
              <button
                onClick={() => setCameraOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-teal-600"
              >
                <Camera className="h-3.5 w-3.5" />
                Live Camera
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleSelectCustomerFile(f);
                }}
              />
            </div>

            {/* Quick Sample Models */}
            {samples.length > 0 && (
              <div className="mt-4 border-t border-[#efeae2] pt-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6c6760]">
                  Or Test With Studio Models
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {samples.map((s) => {
                    const active = !customerFile && selectedSampleId === s.id;
                    return (
                      <button
                        key={s.id}
                        onClick={() => handleSelectSample(s.id)}
                        className={`flex items-center gap-2 rounded-xl border p-1.5 text-left transition ${
                          active
                            ? "border-teal-700 bg-teal-50/60"
                            : "border-[#e7e2da] hover:border-[#c9c2b8]"
                        }`}
                      >
                        <img
                          src={mediaUrl(s.image_url)}
                          alt={s.name}
                          className="h-10 w-8 rounded-lg object-cover"
                        />
                        <span className="truncate text-xs font-medium">
                          {s.name.split(" ")[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* OpenCV Pose & Framing Analysis */}
          {activeJob?.pose_analysis && (
            <div className="rounded-3xl border border-[#e7e2da] bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6c6760]">
                  Pose & Framing Score
                </h3>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  {Math.round(activeJob.pose_analysis.framing_score * 100)}%
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#efeae2]">
                <div
                  className="h-full rounded-full bg-teal-600 transition-all"
                  style={{
                    width: `${Math.round(activeJob.pose_analysis.framing_score * 100)}%`,
                  }}
                />
              </div>
              <p className="mt-2 text-xs text-[#6c6760]">
                {activeJob.pose_analysis.face_box
                  ? "Face & shoulder landmarks detected — head identity protected."
                  : "Silhouette alignment active."}
              </p>
              {activeJob.pose_analysis.warnings.map((w, i) => (
                <p
                  key={i}
                  className="mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800"
                >
                  {w}
                </p>
              ))}
            </div>
          )}
        </section>

        {/* CENTER COLUMN: Virtual Try-On Stage & Lookbook */}
        <section className="space-y-4 lg:col-span-5">
          <div className="rounded-3xl border border-[#e7e2da] bg-white p-5 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">2. Instant Try-On Preview</h2>
              <div className="flex items-center gap-2">
                {completedJobs.length >= 2 && (
                  <button
                    onClick={() => setCompareGridOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      compareGridOpen
                        ? "border-teal-700 bg-teal-700 text-white"
                        : "border-[#e7e2da] bg-[#faf8f5] text-[#171615] hover:border-teal-600"
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Compare Outfits ({completedJobs.length})
                  </button>
                )}
                {activeJob?.status === "completed" && activeJob.result_url && (
                  <a
                    href={mediaUrl(activeJob.result_url)}
                    download={`tryon-${activeJob.garment_name.toLowerCase().replace(/\s+/g, "-")}.png`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#171615] px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Save Look
                  </a>
                )}
              </div>
            </div>

            {compareGridOpen && completedJobs.length >= 2 ? (
              <div>
                <p className="mb-3 text-xs text-[#6c6760]">
                  Comparing multiple outfits on the same customer — click any look to inspect with the before/after slider.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {completedJobs.slice(0, 4).map((job) => (
                    <button
                      key={job.job_id}
                      onClick={() => {
                        setActiveJobId(job.job_id);
                        setCompareGridOpen(false);
                      }}
                      className={`group overflow-hidden rounded-2xl border text-left transition ${
                        job.job_id === activeJob?.job_id
                          ? "border-teal-700 ring-2 ring-teal-700/20"
                          : "border-[#e7e2da] hover:border-[#171615]"
                      }`}
                    >
                      <div className="aspect-[3/4] overflow-hidden bg-[#f1eee8]">
                        <img
                          src={mediaUrl(job.result_url)}
                          alt={job.garment_name}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-103"
                        />
                      </div>
                      <div className="p-2.5">
                        <p className="truncate text-xs font-semibold text-[#171615]">
                          {job.garment_name}
                        </p>
                        <p className="text-[11px] text-[#6c6760]">
                          {job.latency_ms ? `${job.latency_ms} ms` : job.provider}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : activeJob?.status === "completed" && activeJob.result_url ? (
              <>
                <CompareSlider
                  originalUrl={mediaUrl(activeJob.customer_url)}
                  resultUrl={mediaUrl(activeJob.result_url)}
                  maskUrl={activeJob.mask_url ? mediaUrl(activeJob.mask_url) : null}
                  garmentName={activeJob.garment_name}
                />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#faf8f5] px-3.5 py-2.5 text-[11px] text-[#6c6760]">
                  <span>
                    Engine: <strong className="text-[#171615]">{activeJob.provider}</strong>
                    {activeJob.cached && " (instant cache hit)"}
                  </span>
                  <span>
                    Generated in{" "}
                    <strong className="text-[#171615]">
                      {activeJob.latency_ms ?? 0} ms
                    </strong>
                  </span>
                </div>
              </>
            ) : activeJob &&
              (activeJob.status === "queued" || activeJob.status === "processing") ? (
              <div className="flex aspect-[3/4] flex-col items-center justify-center rounded-3xl border border-[#e7e2da] bg-[#faf8f5] p-8 text-center">
                <Loader2 className="mb-4 h-10 w-10 animate-spin text-teal-700" />
                <p className="text-sm font-semibold text-[#171615]">
                  Generating Virtual Try-On...
                </p>
                <p className="mt-1 text-xs text-[#6c6760]">
                  Fitting <strong>{activeJob.garment_name}</strong> ({activeJob.progress}%)
                </p>
                <div className="mt-4 h-2 w-48 overflow-hidden rounded-full bg-[#e7e2da]">
                  <div
                    className="h-full rounded-full bg-teal-600 transition-all duration-300"
                    style={{ width: `${activeJob.progress}%` }}
                  />
                </div>
              </div>
            ) : activeJob?.status === "failed" ? (
              <div className="flex aspect-[3/4] flex-col items-center justify-center rounded-3xl border border-rose-200 bg-rose-50/50 p-8 text-center">
                <AlertTriangle className="mb-3 h-9 w-9 text-rose-600" />
                <p className="text-sm font-semibold text-rose-900">
                  Generation Failed
                </p>
                <p className="mt-1 max-w-xs text-xs text-rose-700">
                  {activeJob.error || "Unknown inference error"}
                </p>
              </div>
            ) : (
              <div className="flex aspect-[3/4] flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#e2dcd2] bg-[#faf8f5] p-8 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-3xl bg-teal-50 text-teal-700">
                  <Wand2 className="h-7 w-7" />
                </div>
                <h3 className="font-serif-display text-xl font-bold text-[#171615]">
                  Ready for Your Virtual Fitting
                </h3>
                <p className="mt-2 max-w-xs text-xs leading-relaxed text-[#6c6760]">
                  Click <strong>Try On</strong> on any garment in the catalogue to see it instantly on your photo, or select multiple outfits to compare them side by side.
                </p>
                {garments[0] && (
                  <button
                    onClick={() => handleTrySingle(garments[0])}
                    className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#171615] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-teal-800"
                  >
                    <Sparkles className="h-4 w-4 text-teal-300" />
                    Quick Demo: Try {garments[0].name}
                  </button>
                )}
              </div>
            )}

            {/* Session Lookbook Strip */}
            {jobs.length > 0 && (
              <div className="mt-4 border-t border-[#efeae2] pt-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6c6760]">
                    Session Lookbook ({jobs.length})
                  </span>
                  {completedJobs.length >= 2 && (
                    <button
                      onClick={() => setCompareGridOpen((v) => !v)}
                      className="text-[11px] font-semibold text-teal-700 hover:underline"
                    >
                      {compareGridOpen ? "Back to Slider" : "Open Side-by-Side Grid"}
                    </button>
                  )}
                </div>
                <div className="flex gap-2.5 overflow-x-auto pb-1">
                  {jobs.map((job) => {
                    const selected =
                      !compareGridOpen && job.job_id === activeJob?.job_id;
                    return (
                      <button
                        key={job.job_id}
                        onClick={() => {
                          setActiveJobId(job.job_id);
                          setCompareGridOpen(false);
                        }}
                        className={`relative w-20 shrink-0 overflow-hidden rounded-xl border text-left transition ${
                          selected
                            ? "border-teal-700 ring-2 ring-teal-700/25"
                            : "border-[#e7e2da] hover:border-[#171615]"
                        }`}
                      >
                        <div className="aspect-[3/4] bg-[#f1eee8]">
                          {job.result_url ? (
                            <img
                              src={mediaUrl(job.result_url)}
                              alt={job.garment_name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center">
                              <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
                            </div>
                          )}
                        </div>
                        <p className="truncate bg-white px-1.5 py-1 text-[10px] font-medium">
                          {job.garment_name}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Store Garment Catalogue */}
        <section className="space-y-4 lg:col-span-4">
          <div className="rounded-3xl border border-[#e7e2da] bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">3. Store Catalogue</h2>
              <span className="text-[11px] text-[#6c6760]">
                {filteredGarments.length} items
              </span>
            </div>

            {/* Category Filter Pills */}
            <div className="mb-3.5 flex flex-wrap gap-1.5">
              {(["all", "upper_body", "lower_body", "dresses"] as const).map(
                (cat) => (
                  <button
                    key={cat}
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      categoryFilter === cat
                        ? "bg-[#171615] text-white"
                        : "bg-[#f4f1ec] text-[#4a4640] hover:bg-[#e8e3da]"
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                )
              )}
            </div>

            {/* Multi-select batch action bar */}
            {selectedGarmentIds.length > 0 && (
              <div className="mb-3 flex items-center justify-between rounded-2xl bg-teal-950 px-3.5 py-2.5 text-white">
                <span className="text-xs font-medium">
                  {selectedGarmentIds.length} outfit
                  {selectedGarmentIds.length > 1 ? "s" : ""} selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setSelectedGarmentIds([])}
                    className="text-[11px] text-white/70 hover:text-white"
                  >
                    Clear
                  </button>
                  <button
                    onClick={handleTrySelectedBatch}
                    className="inline-flex items-center gap-1.5 rounded-full bg-teal-500 px-3.5 py-1 text-xs font-semibold text-teal-950 transition hover:bg-teal-400"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    Try & Compare All
                  </button>
                </div>
              </div>
            )}

            {/* Garment Grid */}
            <div className="grid max-h-[640px] grid-cols-2 gap-3 overflow-y-auto pr-1">
              {filteredGarments.map((g) => {
                const checked = selectedGarmentIds.includes(g.id);
                return (
                  <div
                    key={g.id}
                    className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-[#faf8f5] transition ${
                      checked
                        ? "border-teal-600 ring-2 ring-teal-600/20"
                        : "border-[#e7e2da] hover:border-[#b7afa3]"
                    }`}
                  >
                    {/* Multi-select toggle */}
                    <button
                      onClick={() => toggleSelectGarment(g.id)}
                      title="Select for multi-outfit comparison"
                      className={`absolute top-2 left-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border transition ${
                        checked
                          ? "border-teal-700 bg-teal-700 text-white"
                          : "border-[#d8d1c6] bg-white/90 text-transparent hover:border-teal-600"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>

                    {g.is_custom && (
                      <button
                        onClick={() => handleDeleteGarment(g.id)}
                        title="Remove custom garment"
                        className="absolute top-2 right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-[#6c6760] hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <div className="aspect-[3/4] overflow-hidden bg-white p-2">
                      <img
                        src={mediaUrl(g.image_url)}
                        alt={g.name}
                        className="h-full w-full object-contain transition duration-300 group-hover:scale-104"
                      />
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-2.5">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6c6760]">
                          {g.brand}
                        </p>
                        <h3 className="line-clamp-1 text-xs font-semibold text-[#171615]">
                          {g.name}
                        </h3>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-[#6c6760]">
                          <span>{g.color}</span>
                          {g.price > 0 && (
                            <span className="font-semibold text-[#171615]">
                              ${g.price.toFixed(0)}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => handleTrySingle(g)}
                        className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#171615] py-2 text-xs font-semibold text-white transition hover:bg-teal-700"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-teal-300" />
                        Try On
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={handleSelectCustomerFile}
      />

      <UploadGarmentModal
        open={uploadGarmentOpen}
        onClose={() => setUploadGarmentOpen(false)}
        onUploaded={(newGarment) => setGarments((prev) => [newGarment, ...prev])}
      />

      <EngineStatusModal
        open={engineModalOpen}
        onClose={() => setEngineModalOpen(false)}
        health={health}
        selectedProvider={selectedProvider}
        onSelectProvider={(id) => {
          setSelectedProvider(id);
          setEngineModalOpen(false);
        }}
      />
    </div>
  );
}
