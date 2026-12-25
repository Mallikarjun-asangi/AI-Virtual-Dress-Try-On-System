"use client";

import { CheckCircle2, Cpu, Sparkles, X } from "lucide-react";
import type { HealthResponse } from "@/lib/types";

interface EngineStatusModalProps {
  open: boolean;
  onClose: () => void;
  health: HealthResponse | null;
  selectedProvider: string;
  onSelectProvider: (providerId: string) => void;
}

export function EngineStatusModal({
  open,
  onClose,
  health,
  selectedProvider,
  onSelectProvider,
}: EngineStatusModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-3xl border border-[#e7e2da] bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-[#171615]">
                Virtual Try-On AI Engines
              </h3>
              <p className="text-xs text-[#6c6760]">
                OpenCV {health?.opencv_version ?? "—"} · CUDA GPU:{" "}
                {health?.cuda_available ? "Detected" : "Not detected (CPU mode)"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-[#6c6760] hover:bg-[#f4f1ec]"
            aria-label="Close engine modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          {health?.providers.map((p) => {
            const isSelected =
              selectedProvider === p.id ||
              (selectedProvider === "auto" && p.is_active);
            return (
              <div
                key={p.id}
                className={`rounded-2xl border p-3.5 transition ${
                  isSelected
                    ? "border-teal-600 bg-teal-50/40"
                    : "border-[#e7e2da] bg-[#faf8f5]/60"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#171615]">
                        {p.name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          p.available
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-stone-200 text-stone-600"
                        }`}
                      >
                        {p.available ? "Ready" : "Needs Setup"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#6c6760]">{p.description}</p>
                    {p.setup_hint && (
                      <p className="mt-1.5 rounded-lg bg-white/90 px-2.5 py-1.5 font-mono text-[11px] text-[#4a4640]">
                        {p.setup_hint}
                      </p>
                    )}
                  </div>

                  <button
                    disabled={!p.available}
                    onClick={() => onSelectProvider(p.id)}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      isSelected
                        ? "inline-flex items-center gap-1 bg-teal-700 text-white"
                        : p.available
                        ? "border border-[#171615] text-[#171615] hover:bg-[#171615] hover:text-white"
                        : "cursor-not-allowed bg-stone-200 text-stone-500"
                    }`}
                  >
                    {isSelected ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Active
                      </>
                    ) : (
                      "Use Engine"
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#f4f1ec] px-4 py-3 text-xs text-[#4a4640]">
          <span className="inline-flex items-center gap-1.5">
            <Cpu className="h-4 w-4 text-teal-700" />
            Pluggable VTON interface — swap engines anytime in{" "}
            <code className="font-mono font-semibold">backend/.env</code>.
          </span>
          <button
            onClick={onClose}
            className="rounded-full bg-[#171615] px-4 py-1.5 font-semibold text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
