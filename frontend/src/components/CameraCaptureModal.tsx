"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, X } from "lucide-react";

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
}

export function CameraCaptureModal({
  open,
  onClose,
  onCapture,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setError(null);

    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 960 },
            height: { ideal: 1280 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? `Camera unavailable: ${err.message}`
            : "Camera access denied or unavailable."
        );
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCountdown(null);
    };
  }, [open, facingMode]);

  if (!open) return null;

  const snapNow = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const vw = video.videoWidth || 768;
    const vh = video.videoHeight || 1024;
    canvas.width = vw;
    canvas.height = vh;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (facingMode === "user") {
      ctx.translate(vw, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, vw, vh);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera-capture-${Date.now()}.png`, {
          type: "image/png",
        });
        onCapture(file);
        onClose();
      },
      "image/png",
      0.95
    );
  };

  const triggerCountdown = () => {
    if (countdown !== null) return;
    setCountdown(3);
    let current = 3;
    const interval = setInterval(() => {
      current -= 1;
      if (current <= 0) {
        clearInterval(interval);
        setCountdown(null);
        snapNow();
      } else {
        setCountdown(current);
      }
    }, 1000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-lg overflow-hidden rounded-3xl bg-[#141413] text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold">Live Try-On Camera</h3>
            <p className="text-xs text-white/60">
              Align your head & shoulders inside the silhouette guide
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-white/70 transition hover:bg-white/10 hover:text-white"
            aria-label="Close camera"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative aspect-[3/4] w-full bg-black">
          {error ? (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
              <Camera className="mb-3 h-10 w-10 text-rose-400" />
              <p className="text-sm text-white/80">{error}</p>
              <p className="mt-2 text-xs text-white/50">
                Allow browser camera permissions or upload a photo directly.
              </p>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${
                  facingMode === "user" ? "-scale-x-100" : ""
                }`}
              />
              {/* Silhouette framing guide */}
              <svg
                viewBox="0 0 300 400"
                className="pointer-events-none absolute inset-0 h-full w-full opacity-60"
                fill="none"
              >
                <ellipse
                  cx="150"
                  cy="76"
                  rx="30"
                  ry="38"
                  stroke="white"
                  strokeWidth="1.5"
                  strokeDasharray="6 6"
                />
                <path
                  d="M78 165 C90 128, 210 128, 222 165 L234 380 L66 380 Z"
                  stroke="white"
                  strokeWidth="1.5"
                  strokeDasharray="6 6"
                />
              </svg>

              {countdown !== null && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                  <span className="font-serif-display text-8xl font-bold text-white drop-shadow-lg">
                    {countdown}
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        <canvas ref={canvasRef} className="hidden" />

        <div className="flex items-center justify-between gap-3 border-t border-white/10 px-5 py-4">
          <button
            onClick={() =>
              setFacingMode((m) => (m === "user" ? "environment" : "user"))
            }
            className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-white/80 transition hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Flip Camera
          </button>

          <div className="flex items-center gap-2">
            <button
              disabled={Boolean(error) || countdown !== null}
              onClick={triggerCountdown}
              className="rounded-full border border-white/20 px-4 py-2 text-xs font-medium text-white transition hover:bg-white/10 disabled:opacity-40"
            >
              3s Timer
            </button>
            <button
              disabled={Boolean(error) || countdown !== null}
              onClick={snapNow}
              className="inline-flex items-center gap-2 rounded-full bg-teal-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-teal-500 disabled:opacity-40"
            >
              <Camera className="h-4 w-4" />
              Capture Now
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
