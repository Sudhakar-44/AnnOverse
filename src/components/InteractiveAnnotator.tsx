/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from "react";
import { AnnotatedObject, MaterialType } from "../types.js";
import { Move, Maximize2, Trash2, ShieldAlert } from "lucide-react";

interface InteractiveAnnotatorProps {
  imageUrl: string;
  annotations: AnnotatedObject[];
  onUpdateAnnotations: (updated: AnnotatedObject[]) => void;
  selectedId: number | null;
  onSelectId: (id: number | null) => void;
}

export const InteractiveAnnotator: React.FC<InteractiveAnnotatorProps> = ({
  imageUrl,
  annotations,
  onUpdateAnnotations,
  selectedId,
  onSelectId,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<{
    type: "move" | "resize" | "draw" | null;
    boxId: number | null;
    startX: number;
    startY: number;
    originalBbox: [number, number, number, number] | null;
  }>({
    type: null,
    boxId: null,
    startX: 0,
    startY: 0,
    originalBbox: null,
  });

  // Track draw start for click-and-drag box creation
  const [drawBox, setDrawBox] = useState<[number, number, number, number] | null>(null);

  /**
   * Get 0-1000 normalized coordinates from client MouseEvent
   */
  const getNormalizedCoords = (e: React.MouseEvent): { x: number; y: number } | null => {
    if (!containerRef.current) return null;
    const rect = containerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1000;
    const y = ((e.clientY - rect.top) / rect.height) * 1000;
    return {
      x: Math.max(0, Math.min(1000, x)),
      y: Math.max(0, Math.min(1000, y)),
    };
  };

  /**
   * Determine confidence color
   */
  const getConfidenceColor = (conf: number): { border: string; bg: string; text: string } => {
    if (conf >= 0.80) {
      return { border: "border-emerald-500", bg: "bg-emerald-500/10", text: "text-emerald-400 bg-emerald-950/80" };
    } else if (conf >= 0.60) {
      return { border: "border-amber-500", bg: "bg-amber-500/10", text: "text-amber-400 bg-amber-950/80" };
    } else {
      return { border: "border-rose-500 animate-pulse", bg: "bg-rose-500/10", text: "text-rose-400 bg-rose-950/80" };
    }
  };

  /**
   * Handle Mouse Down to trigger Move or Resize
   */
  const handleBoxMouseDown = (
    e: React.MouseEvent,
    boxId: number,
    type: "move" | "resize"
  ) => {
    e.stopPropagation();
    e.preventDefault();
    onSelectId(boxId);

    const coords = getNormalizedCoords(e);
    if (!coords) return;

    const targetBox = annotations.find((b) => b.id === boxId);
    if (!targetBox) return;

    setDragState({
      type,
      boxId,
      startX: coords.x,
      startY: coords.y,
      originalBbox: [...targetBox.bbox] as [number, number, number, number],
    });
  };

  /**
   * Handle Mouse Down on background to trigger Click-and-Drag Drawing
   */
  const handleBackgroundMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    onSelectId(null);

    const coords = getNormalizedCoords(e);
    if (!coords) return;

    setDragState({
      type: "draw",
      boxId: null,
      startX: coords.x,
      startY: coords.y,
      originalBbox: null,
    });
    setDrawBox([coords.x, coords.y, coords.x, coords.y]);
  };

  /**
   * Process active dragging states
   */
  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragState.type) return;
    const coords = getNormalizedCoords(e);
    if (!coords) return;

    const dx = coords.x - dragState.startX;
    const dy = coords.y - dragState.startY;

    if (dragState.type === "move" && dragState.boxId !== null && dragState.originalBbox) {
      const [xmin, ymin, xmax, ymax] = dragState.originalBbox;
      const width = xmax - xmin;
      const height = ymax - ymin;

      // Restrict translation within bounds [0, 1000]
      let newXmin = xmin + dx;
      let newYmin = ymin + dy;

      if (newXmin < 0) newXmin = 0;
      if (newYmin < 0) newYmin = 0;
      if (newXmin + width > 1000) newXmin = 1000 - width;
      if (newYmin + height > 1000) newYmin = 1000 - height;

      const newXmax = newXmin + width;
      const newYmax = newYmin + height;

      const updated = annotations.map((b) => {
        if (b.id === dragState.boxId) {
          return { ...b, bbox: [newXmin, newYmin, newXmax, newYmax] as [number, number, number, number] };
        }
        return b;
      });
      onUpdateAnnotations(updated);
    } 
    
    else if (dragState.type === "resize" && dragState.boxId !== null && dragState.originalBbox) {
      const [xmin, ymin] = dragState.originalBbox;
      
      // Resize handles bottom-right corner primarily
      const newXmax = Math.max(xmin + 10, Math.min(1000, dragState.originalBbox[2] + dx));
      const newYmax = Math.max(ymin + 10, Math.min(1000, dragState.originalBbox[3] + dy));

      const updated = annotations.map((b) => {
        if (b.id === dragState.boxId) {
          return { ...b, bbox: [xmin, ymin, newXmax, newYmax] as [number, number, number, number] };
        }
        return b;
      });
      onUpdateAnnotations(updated);
    } 
    
    else if (dragState.type === "draw") {
      setDrawBox((prev) => {
        if (!prev) return null;
        return [prev[0], prev[1], coords.x, coords.y];
      });
    }
  };

  /**
   * Conclude Dragging operations
   */
  const handleMouseUp = () => {
    if (!dragState.type) return;

    if (dragState.type === "draw" && drawBox) {
      const xmin = Math.min(drawBox[0], drawBox[2]);
      const ymin = Math.min(drawBox[1], drawBox[3]);
      const xmax = Math.max(drawBox[0], drawBox[2]);
      const ymax = Math.max(drawBox[1], drawBox[3]);

      // Only add box if it has an audible dimension (e.g. width/height > 15 scale points)
      if (xmax - xmin > 15 && ymax - ymin > 15) {
        const nextId = annotations.length > 0 ? Math.max(...annotations.map((a) => a.id)) + 1 : 1;
        const newObj: AnnotatedObject = {
          id: nextId,
          label: "Object",
          material: "UNKNOWN",
          confidence: 1.0,
          bbox: [Math.round(xmin), Math.round(ymin), Math.round(xmax), Math.round(ymax)],
          description: "Manually drawn annotation.",
        };
        onUpdateAnnotations([...annotations, newObj]);
        onSelectId(nextId);
      }
    }

    setDragState({
      type: null,
      boxId: null,
      startX: 0,
      startY: 0,
      originalBbox: null,
    });
    setDrawBox(null);
  };

  return (
    <div className="relative w-full aspect-video select-none bg-[#0A0B0E] bg-[radial-gradient(#20242D_1px,transparent_1px)] bg-[size:16px_16px] rounded-lg border border-white/5 overflow-hidden flex items-center justify-center">
      {/* Bounding wrapper that shrink-wraps exactly to the rendered image size */}
      <div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onMouseDown={handleBackgroundMouseDown}
        className="relative max-w-full max-h-full w-fit h-fit cursor-crosshair flex items-center justify-center overflow-hidden"
      >
        <img
          src={imageUrl}
          alt="tactile-annotator"
          referrerPolicy="no-referrer"
          className="max-h-full max-w-full object-contain pointer-events-none select-none block"
        />

        {/* Scaled overlays for existing bounding boxes */}
        {annotations.map((box) => {
          const [xmin, ymin, xmax, ymax] = box.bbox;
          const left = `${xmin / 10}%`;
          const top = `${ymin / 10}%`;
          const width = `${(xmax - xmin) / 10}%`;
          const height = `${(ymax - ymin) / 10}%`;

          const colors = getConfidenceColor(box.confidence);
          const isSelected = box.id === selectedId;

          return (
            <div
              key={box.id}
              style={{ left, top, width, height }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectId(box.id);
              }}
              className={`absolute border-2 transition-shadow duration-150 group/box flex flex-col justify-between ${
                colors.border
              } ${colors.bg} ${
                isSelected ? "ring-2 ring-cyan-400 ring-offset-2 ring-offset-[#0A0B0E] z-30 shadow-lg shadow-black/80" : "z-10 hover:z-20 hover:shadow-md hover:shadow-black/50"
              }`}
            >
              {/* Header Label bar with controls */}
              <div
                onMouseDown={(e) => handleBoxMouseDown(e, box.id, "move")}
                className="w-full flex items-center justify-between p-1 select-none cursor-move shrink-0"
              >
                <span className={`text-[8px] font-mono font-bold uppercase px-1.5 py-0.5 rounded leading-none shadow flex items-center gap-1 ${colors.text}`}>
                  #{box.id} {box.material || "UNKNOWN"}
                  {box.confidence < 0.60 && (
                    <span className="text-[7px] text-rose-300 font-bold bg-rose-950 px-1 py-0.2 rounded border border-rose-500/20 flex items-center gap-0.5 animate-pulse">
                      <ShieldAlert size={8} /> Needs Review
                    </span>
                  )}
                </span>
                
                {isSelected && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateAnnotations(annotations.filter((b) => b.id !== box.id));
                      onSelectId(null);
                    }}
                    className="p-0.5 bg-rose-950 text-rose-400 hover:text-white rounded border border-rose-500/30 shadow transition-colors"
                    title="Delete"
                  >
                    <Trash2 size={8} />
                  </button>
                )}
              </div>

              {/* Resize Handle (Bottom-Right corner) */}
              {isSelected && (
                <div
                  onMouseDown={(e) => handleBoxMouseDown(e, box.id, "resize")}
                  className="absolute bottom-0 right-0 w-3 h-3 bg-cyan-400 border border-[#0A0B0E] rounded-tl cursor-se-resize flex items-center justify-center shadow-md shadow-black z-40 hover:scale-110 active:scale-95 transition-transform"
                  title="Resize"
                >
                  <Maximize2 size={6} className="text-black rotate-90" />
                </div>
              )}
            </div>
          );
        })}

        {/* Temporary overlay while drawing a new box */}
        {drawBox && (
          <div
            style={{
              left: `${Math.min(drawBox[0], drawBox[2]) / 10}%`,
              top: `${Math.min(drawBox[1], drawBox[3]) / 10}%`,
              width: `${Math.abs(drawBox[2] - drawBox[0]) / 10}%`,
              height: `${Math.abs(drawBox[3] - drawBox[1]) / 10}%`,
            }}
            className="absolute border-2 border-dashed border-cyan-400 bg-cyan-500/10 z-50 pointer-events-none"
          />
        )}
      </div>
    </div>
  );
};
