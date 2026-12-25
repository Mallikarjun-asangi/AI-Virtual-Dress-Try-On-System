"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  fetchGarments,
  fetchSamples,
  fetchTryOnJob,
  mediaUrl,
  startBatchTryOn,
  triggerPrivacyCleanup,
} from "@/lib/api";
import type { Garment, SampleModel, TryOnJob } from "@/lib/types";
import { CameraCaptureModal } from "@/components/CameraCaptureModal";

type KioskStep = "capture" | "select" | "results";

export default function KioskPage() {
  const [step, setStep] = useState<KioskStep>("capture");
  const [garments, setGarments] = useState<Garment[]>([]);
  const [samples, setSamples] = useState<SampleModel[]>([]);

  const [customerFile, setCustomerFile] = useState<File | null>(null);
  const [customerPreview, setCustomerPreview] = useState<string>("");
  const [sampleId, setSampleId] = useState<string | null>(null);
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [jobs, setJobs] = useState<TryOnJob[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetchGarments(), fetchSamples()])
      .then(([g, s]) => {
        setGarments(g);
        setSamples(s);
      })
      .catch(() => {});
  }, []);

  const pendingIds = useMemo(
    () =>
      jobs
        .filter((j) => j.status === "queued" || j.status === "processing")
        .map((j) => j.job_id),
    [jobs]
  );

  useEffect(() => {
    if (pendingIds.length === 0) return;
    const t = setInterval(async () => {
      try {
        const res = await Promise.all(pendingIds.map((id) => fetchTryOnJob(id)));
        const map = new Map(res.map((r) => [r.job_id, r]));
        setJobs((prev) => prev.map((j) => map.get(j.job_id) ?? j));
      } catch {
        // ignore transient poll errors
      }
    }, 500);
    return () => clearInterval(t);
  }, [pendingIds]);

  const handleCapture = (file: File) => {
    if (customerPreview) URL.revokeObjectURL(customerPreview);
    setCustomerFile(file);
    setCustomerPreview(URL.createObjectURL(file));
    setSampleId(null);
    setStep("select");
  };

  const handleUseDemo = (id: string) => {
    setCustomerFile(null);
    setSampleId(id);
    setStep("select");
  };

  const togglePick = (id: string) => {
    setPickedIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 4
        ? [...prev, id]
        : prev
    );
  };

  const handleGenerate = async () => {
    if (pickedIds.length === 0) return;
    const created = await startBatchTryOn({
      garmentIds: pickedIds,
      customerFile,
      sampleModelId: sampleId,
    });
    setJobs(created);
    setStep("results");
  };

  const handlePrivacyReset = async () => {
    try {
      await triggerPrivacyCleanup(0);
    } catch {
      // ignore if offline
    }
    if (customerPreview) URL.revokeObjectURL(customerPreview);
    setCustomerFile(null);
    setCustomerPreview("");
    setSampleId(null);
    setPickedIds([]);
    setJobs([]);
    setStep("capture");
    setResetMessage("Session cleared — customer photos permanently deleted.");
    setTimeout(() => setResetMessage(null), 4000);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#111110] text-white">
      {/* Kiosk Header */}
      <header className="flex items-center justify-between border-b border-white/10 px-6 py-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-2 text-xs font-medium text-white/80 hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" />
            Exit Kiosk
          </Link>
          <div>
            <h1 className="font-serif-display text-xl font-bold">
              Atelier AI Smart Mirror
            </h1>
            <p className="text-[11px] uppercase tracking-widest text-teal-300/80">
              In-Store Touch Kiosk
            </p>
          </div>
        </div>

        <button
          onClick={handlePrivacyReset}
          className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-600/80"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Shopper / Clear Photos
        </button>
      </header>

      {resetMessage && (
        <div className="bg-teal-900/70 px-6 py-2.5 text-center text-xs font-medium text-teal-100">
          <ShieldCheck className="mr-1.5 inline h-4 w-4" />
          {resetMessage}
        </div>
      )}

      {/* Stepper */}
      <div className="mx-auto flex w-full max-w-4xl items-center justify-center gap-4 px-6 pt-6">
        {(
          [
            ["capture", "1. Take Photo"],
            ["select", "2. Pick Up to 4 Outfits"],
            ["results", "3. Compare Your Looks"],
          ] as const
        ).map(([key, label]) => (
          <div
            key={key}
            className={`rounded-full px-4 py-2 text-xs font-semibold ${
              step === key
                ? "bg-teal-500 text-teal-950"
                : "bg-white/10 text-white/60"
            }`}
          >
            {label}
          </div>
        ))}
      </div>

      {/* Kiosk Stage */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-8">
        {step === "capture" && (
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="font-serif-display text-4xl font-bold">
              Try On Any Outfit in Seconds
            </h2>
            <p className="mt-3 text-sm text-white/70">
              Skip the fitting room queue. Step in front of the mirror camera or pick a demo model to begin. Your photo is automatically wiped when you finish.
            </p>

            <div className="mt-8 flex flex-col items-center gap-4 sm:flex-row sm:justify-center">
              <button
                onClick={() => setCameraOpen(true)}
                className="inline-flex items-center gap-3 rounded-full bg-teal-500 px-8 py-4 text-base font-bold text-teal-950 shadow-lg transition hover:bg-teal-400"
              >
                <Camera className="h-5 w-5" />
                Open Mirror Camera
              </button>
            </div>

            {samples.length > 0 && (
              <div className="mt-10 border-t border-white/10 pt-6">
                <p className="mb-4 text-xs uppercase tracking-widest text-white/50">
                  Instant Demo Models (No Camera Needed)
                </p>
                <div className="flex justify-center gap-4">
                  {samples.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => handleUseDemo(s.id)}
                      className="flex flex-col items-center rounded-2xl border border-white/15 bg-white/5 p-3 transition hover:border-teal-400 hover:bg-white/10"
                    >
                      <img
                        src={mediaUrl(s.image_url)}
                        alt={s.name}
                        className="h-36 w-28 rounded-xl object-cover"
                      />
                      <span className="mt-2 text-xs font-semibold">{s.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {step === "select" && (
          <div>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif-display text-3xl font-bold">
                  Tap Outfits to Try On
                </h2>
                <p className="text-sm text-white/60">
                  Select 1 to 4 outfits to compare side-by-side
                </p>
              </div>
              <button
                disabled={pickedIds.length === 0}
                onClick={handleGenerate}
                className="inline-flex items-center gap-2 rounded-full bg-teal-500 px-7 py-3.5 text-sm font-bold text-teal-950 transition hover:bg-teal-400 disabled:opacity-40"
              >
                <Sparkles className="h-4 w-4" />
                Try On {pickedIds.length || ""} Outfit
                {pickedIds.length === 1 ? "" : "s"}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {garments.map((g) => {
                const picked = pickedIds.includes(g.id);
                return (
                  <button
                    key={g.id}
                    onClick={() => togglePick(g.id)}
                    className={`relative overflow-hidden rounded-3xl border text-left transition ${
                      picked
                        ? "border-teal-400 bg-teal-950/60 ring-2 ring-teal-400"
                        : "border-white/10 bg-white/5 hover:border-white/30"
                    }`}
                  >
                    <div
                      className={`absolute top-3 right-3 z-10 flex h-8 w-8 items-center justify-center rounded-full ${
                        picked
                          ? "bg-teal-400 text-teal-950"
                          : "border border-white/30 bg-black/40 text-transparent"
                      }`}
                    >
                      <Check className="h-4 w-4" />
                    </div>
                    <div className="aspect-[3/4] bg-white p-3">
                      <img
                        src={mediaUrl(g.image_url)}
                        alt={g.name}
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div className="p-3.5">
                      <p className="text-xs text-white/60">{g.brand}</p>
                      <p className="truncate text-sm font-semibold">{g.name}</p>
                      <p className="mt-0.5 text-xs font-bold text-teal-300">
                        ${g.price.toFixed(0)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === "results" && (
          <div>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif-display text-3xl font-bold">
                  Your Virtual Lookbook
                </h2>
                <p className="text-sm text-white/60">
                  Compare your selected outfits side by side
                </p>
              </div>
              <button
                onClick={() => setStep("select")}
                className="rounded-full border border-white/20 px-5 py-2.5 text-xs font-semibold hover:bg-white/10"
              >
                Try More Outfits
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {jobs.map((job) => (
                <div
                  key={job.job_id}
                  className="overflow-hidden rounded-3xl border border-white/15 bg-white/5"
                >
                  <div className="aspect-[3/4] bg-black/40">
                    {job.status === "completed" && job.result_url ? (
                      <img
                        src={mediaUrl(job.result_url)}
                        alt={job.garment_name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-white/70">
                        <Loader2 className="h-7 w-7 animate-spin text-teal-400" />
                        Fitting... {job.progress}%
                      </div>
                    )}
                  </div>
                  <div className="p-3.5">
                    <p className="truncate text-sm font-semibold">
                      {job.garment_name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-white/55">
                      {job.latency_ms ? `${job.latency_ms} ms` : job.status}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={handleCapture}
      />
    </div>
  );
}
