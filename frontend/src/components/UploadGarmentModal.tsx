"use client";

import { useState } from "react";
import { Upload, X } from "lucide-react";
import { uploadCustomGarment } from "@/lib/api";
import type { Garment, GarmentCategory } from "@/lib/types";

interface UploadGarmentModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (garment: Garment) => void;
}

export function UploadGarmentModal({
  open,
  onClose,
  onUploaded,
}: UploadGarmentModalProps) {
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("Store Collection");
  const [category, setCategory] = useState<GarmentCategory>("upper_body");
  const [price, setPrice] = useState("129");
  const [color, setColor] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleFileChange = (f: File | null) => {
    setFile(f);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(f ? URL.createObjectURL(f) : null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !name.trim()) {
      setError("Please add a garment name and photo.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await uploadCustomGarment({
        name: name.trim(),
        brand: brand.trim() || "In-Store Scan",
        category,
        price: Number(price) || 0,
        color: color.trim() || "Assorted",
        description: description.trim() || name.trim(),
        image: file,
      });
      onUploaded(created);
      setName("");
      setColor("");
      setDescription("");
      handleFileChange(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl border border-[#e7e2da] bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-[#171615]">
              Add Garment to Catalogue
            </h3>
            <p className="text-xs text-[#6c6760]">
              Upload a flat-lay or hanger photo from the store rack
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-2 text-[#6c6760] hover:bg-[#f4f1ec]"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#ddd6ca] bg-[#faf8f5] p-4 text-center transition hover:border-teal-600">
            {preview ? (
              <img
                src={preview}
                alt="Garment preview"
                className="h-36 w-28 rounded-xl object-contain"
              />
            ) : (
              <>
                <Upload className="mb-2 h-6 w-6 text-teal-700" />
                <span className="text-xs font-medium text-[#171615]">
                  Click to upload clothing photo (PNG / JPG)
                </span>
                <span className="mt-0.5 text-[11px] text-[#6c6760]">
                  Clean light background works best
                </span>
              </>
            )}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#4a4640]">
                Garment Name *
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Floral Summer Sundress"
                className="w-full rounded-xl border border-[#e7e2da] px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#4a4640]">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GarmentCategory)}
                className="w-full rounded-xl border border-[#e7e2da] bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              >
                <option value="upper_body">Upper Body (Tops / Jackets)</option>
                <option value="lower_body">Lower Body (Trousers / Skirts)</option>
                <option value="dresses">Dresses / Full Outfits</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#4a4640]">
                Price ($)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full rounded-xl border border-[#e7e2da] px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#4a4640]">
                Brand
              </label>
              <input
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full rounded-xl border border-[#e7e2da] px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#4a4640]">
                Color
              </label>
              <input
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Coral Red"
                className="w-full rounded-xl border border-[#e7e2da] px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#4a4640]">
              AI Description Prompt (helps IDM-VTON / CatVTON)
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. short-sleeve floral midi dress in lightweight cotton"
              className="w-full rounded-xl border border-[#e7e2da] px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[#e7e2da] px-4 py-2 text-xs font-medium text-[#4a4640] hover:bg-[#faf8f5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-full bg-[#171615] px-5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? "Adding..." : "Add to Store Catalogue"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
