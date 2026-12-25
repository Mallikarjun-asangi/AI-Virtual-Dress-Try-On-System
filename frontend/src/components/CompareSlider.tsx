"use client";

import { useCallback, useRef, useState } from "react";
import { Columns2, Eye, MoveHorizontal, SlidersHorizontal } from "lucide-react";

interface CompareSliderProps {
  originalUrl: string;
  resultUrl: string;
  maskUrl?: string | null;
  garmentName: string;
}

type ViewMode = "slider" | "side-by-side" | "mask";

export function CompareSlider({
  originalUrl,
  resultUrl,
  maskUrl,
  garmentName,
}: CompareSliderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [split, setSplit] = useState(50);
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<ViewMode>("slider");

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplit(Math.max(2, Math.min(98, pct)));
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-full border border-[#e7e2da] bg-white p-1 text-xs font-medium shadow-xs">
          <button
            onClick={() => setMode("slider")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition ${
              mode === "slider"
                ? "bg-[#171615] text-white"
                : "text-[#6c6760] hover:text-[#171615]"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Before / After Slider
          </button>
          <button
            onClick={() => setMode("side-by-side")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition ${
              mode === "side-by-side"
                ? "bg-[#171615] text-white"
                : "text-[#6c6760] hover:text-[#171615]"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            Side by Side
          </button>
          {maskUrl && (
            <button
              onClick={() => setMode("mask")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition ${
                mode === "mask"
                  ? "bg-[#171615] text-white"
                  : "text-[#6c6760] hover:text-[#171615]"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Agnostic Mask
            </button>
          )}
        </div>
        <span className="text-xs text-[#6c6760]">
          Showing <strong className="font-semibold text-[#171615]">{garmentName}</strong>
        </span>
      </div>

      {mode === "slider" && (
        <div
          ref={containerRef}
          onPointerDown={(e) => {
            setDragging(true);
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            updateSplitFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!dragging) return;
            updateSplitFromClientX(e.clientX);
          }}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          className="relative mx-auto aspect-[3/4] w-full max-w-[460px] cursor-ew-resize select-none overflow-hidden rounded-3xl border border-[#e7e2da] bg-[#efece6] shadow-md"
        >
          {/* AI Result (bottom full layer) */}
          <img
            src={resultUrl}
            alt={`AI Try-On: ${garmentName}`}
            draggable={false}
            className="h-full w-full object-cover"
          />

          {/* Original Customer Photo (top clipped layer) */}
          <div
            className="absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
          >
            <img
              src={originalUrl}
              alt="Original Customer Photo"
              draggable={false}
              className="h-full w-full object-cover"
            />
          </div>

          {/* Divider line & knob */}
          <div
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.4)]"
            style={{ left: `${split}%` }}
          >
            <div className="absolute top-1/2 left-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#171615]/90 text-white shadow-lg">
              <MoveHorizontal className="h-4 w-4" />
            </div>
          </div>

          <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/55 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
            Original
          </span>
          <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-teal-700/85 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
            AI Try-On
          </span>
        </div>
      )}

      {mode === "side-by-side" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-[#e7e2da] bg-[#efece6]">
            <img
              src={originalUrl}
              alt="Original"
              className="h-full w-full object-cover"
            />
            <span className="absolute top-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white">
              Original
            </span>
          </div>
          <div className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-[#e7e2da] bg-[#efece6]">
            <img
              src={resultUrl}
              alt={`AI Try-On: ${garmentName}`}
              className="h-full w-full object-cover"
            />
            <span className="absolute top-3 left-3 rounded-full bg-teal-700/90 px-2.5 py-1 text-[11px] font-medium text-white">
              AI Try-On
            </span>
          </div>
        </div>
      )}

      {mode === "mask" && maskUrl && (
        <div className="relative mx-auto aspect-[3/4] w-full max-w-[460px] overflow-hidden rounded-3xl border border-[#e7e2da] bg-[#efece6] shadow-md">
          <img
            src={maskUrl}
            alt="Clothing-agnostic region mask"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-black/70 p-3 text-xs text-white/90 backdrop-blur-md">
            <strong className="font-semibold">Clothing-Agnostic Mask:</strong>{" "}
            Highlighted zone shows the target garment region analyzed by OpenCV while preserving face & identity.
          </div>
        </div>
      )}
    </div>
  );
}
