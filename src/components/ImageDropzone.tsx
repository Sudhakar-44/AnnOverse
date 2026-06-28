/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from "react";
import { UploadCloud, Image as ImageIcon, Trash2, Layers } from "lucide-react";
import { ActiveImageFile } from "../types.js";

interface ImageDropzoneProps {
  imageFiles: ActiveImageFile[];
  onImagesSelected: (files: File[]) => void;
  onRemoveImage: (id: string) => void;
  onSelectActiveImage: (id: string) => void;
  activeImageId: string | null;
}

export const ImageDropzone: React.FC<ImageDropzoneProps> = ({
  imageFiles,
  onImagesSelected,
  onRemoveImage,
  onSelectActiveImage,
  activeImageId,
}) => {
  const [isDragActive, setIsDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files = (Array.from(e.dataTransfer.files) as File[]).filter((file) =>
        file.type.startsWith("image/")
      );
      if (files.length > 0) {
        onImagesSelected(files);
      }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = (Array.from(e.target.files) as File[]).filter((file) =>
        file.type.startsWith("image/")
      );
      if (files.length > 0) {
        onImagesSelected(files);
      }
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className="space-y-4">
      {/* Drop Area */}
      <div
        id="image-dropzone"
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        onClick={triggerFileInput}
        className={`relative border border-dashed rounded-lg p-5 text-center cursor-pointer transition-all duration-200 ${
          isDragActive
            ? "border-cyan-500 bg-cyan-950/10"
            : "border-white/10 bg-[#0D0F14]/55 hover:border-slate-500 hover:bg-slate-900/40"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          multiple
          accept="image/*"
          onChange={handleChange}
        />
        <div className="flex flex-col items-center justify-center space-y-2">
          <div className="p-2.5 bg-[#12141A] rounded-lg text-cyan-400 border border-white/5">
            <UploadCloud size={24} />
          </div>
          <p className="font-semibold text-slate-200 text-xs">
            Drag & drop images here, or <span className="text-cyan-400 hover:underline">browse</span>
          </p>
          <p className="text-[10px] text-slate-500">
            Supports JPEG, PNG, WEBP (Max 15MB)
          </p>
        </div>
      </div>

      {/* Thumbnails list */}
      {imageFiles.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 tracking-wider uppercase px-1">
            <span>Project Assets ({imageFiles.length})</span>
            <span className="flex items-center gap-1">
              <Layers size={10} />
              Session Queue
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-1 gap-1.5 max-h-72 overflow-y-auto pr-1">
            {imageFiles.map((item) => {
              const isActive = item.id === activeImageId;
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectActiveImage(item.id)}
                  className={`group relative flex items-center gap-2 p-1.5 rounded-md border text-left cursor-pointer transition-all duration-150 ${
                    isActive
                      ? "bg-cyan-500/10 border-cyan-500/20 ring-1 ring-cyan-500/10"
                      : "bg-[#0D0F14] border-white/5 hover:bg-white/5 hover:border-white/10"
                  }`}
                >
                  {/* Thumbnail Preview */}
                  <div className="relative w-10 h-10 rounded bg-[#0A0B0E] overflow-hidden flex-shrink-0 flex items-center justify-center border border-white/5">
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="w-full h-full object-cover"
                    />
                    {item.status === "loading" && (
                      <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center">
                        <div className="w-3 h-3 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin"></div>
                      </div>
                    )}
                  </div>

                  {/* File Info */}
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-medium text-slate-200 truncate leading-tight">
                      {item.file.name}
                    </p>
                    <p className="text-[9px] text-slate-500">
                      {(item.file.size / (1024 * 1024)).toFixed(2)} MB •{" "}
                      <span
                        className={`font-semibold uppercase ${
                          item.status === "success"
                            ? "text-cyan-400"
                            : item.status === "error"
                            ? "text-red-400"
                            : item.status === "loading"
                            ? "text-cyan-400"
                            : "text-slate-400"
                        }`}
                      >
                        {item.status === "success" ? "Done" : item.status}
                      </span>
                    </p>
                  </div>

                  {/* Delete Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveImage(item.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-500/20 text-slate-500 hover:text-red-400 rounded transition-all duration-150 flex-shrink-0"
                    title="Remove image"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
