/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { Trash2, Plus, AlertCircle } from "lucide-react";
import { AnnotatedObject, MaterialType } from "../types.js";

interface AnnotationsTableProps {
  objects: AnnotatedObject[];
  onUpdateObject: (id: number, updated: Partial<AnnotatedObject>) => void;
  onDeleteObject: (id: number) => void;
  onAddManualObject: () => void;
}

const MATERIAL_OPTIONS: MaterialType[] = [
  "PET",
  "HDPE",
  "PVC",
  "LDPE",
  "UNKNOWN",
];

const MATERIAL_BADGE_CLASSES: Record<MaterialType, string> = {
  PET: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20",
  HDPE: "bg-amber-500/10 text-amber-400 border-amber-500/20",
  PVC: "bg-red-500/10 text-red-400 border-red-500/20",
  LDPE: "bg-orange-500/10 text-orange-400 border-orange-500/20",
  UNKNOWN: "bg-slate-500/10 text-slate-400 border-slate-500/20",
};

export const AnnotationsTable: React.FC<AnnotationsTableProps> = ({
  objects,
  onUpdateObject,
  onDeleteObject,
  onAddManualObject,
}) => {
  const handleBboxChange = (
    id: number,
    bboxIndex: number,
    value: string,
    currentBbox: [number, number, number, number]
  ) => {
    const parsedVal = Math.max(0, Math.min(1000, parseInt(value) || 0));
    const newBbox = [...currentBbox] as [number, number, number, number];
    newBbox[bboxIndex] = parsedVal;
    onUpdateObject(id, { bbox: newBbox });
  };

  return (
    <div className="space-y-3">
      {/* Table Header Controls */}
      <div className="flex items-center justify-between px-1">
        <div className="space-y-0.5">
          <h3 className="font-bold text-slate-200 text-xs uppercase tracking-wider flex items-center gap-1.5">
            Detection Records ({objects.length})
          </h3>
          <p className="text-[10px] text-slate-500">
            Coordinates `xmin, ymin, xmax, ymax` are normalized on a 0-1000 scale.
          </p>
        </div>
        <button
          onClick={onAddManualObject}
          className="flex items-center gap-1 bg-[#1A1D23] border border-white/10 hover:bg-slate-800 text-[11px] font-medium text-slate-300 px-2.5 py-1 rounded transition-colors"
        >
          <Plus size={12} />
          Add BBox
        </button>
      </div>

      {objects.length === 0 ? (
        <div className="border border-white/5 bg-[#0D0F14] rounded p-6 text-center text-slate-500 flex flex-col items-center justify-center space-y-2">
          <AlertCircle size={20} className="text-slate-600" />
          <p className="text-xs">No active annotation objects detected yet.</p>
          <p className="text-[10px] text-slate-600">
            Upload an image and run the AI analyzer to generate bounding boxes.
          </p>
        </div>
      ) : (
        <div className="border border-white/5 bg-[#0D0F14] rounded overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#12141A] border-b border-white/5 text-slate-500 text-[10px] font-bold tracking-wider uppercase">
                  <th className="py-2 px-3 w-12 text-center font-mono">ID</th>
                  <th className="py-2 px-2 min-w-[130px]">Object</th>
                  <th className="py-2 px-2 min-w-[110px]">Material</th>
                  <th className="py-2 px-2 min-w-[90px]">Conf</th>
                  <th className="py-2 px-2 min-w-[190px]">BBox [X, Y, W, H]</th>
                  <th className="py-2 px-2 min-w-[170px]">Description</th>
                  <th className="py-2 px-3 w-10 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-[11px] text-slate-300 font-sans">
                {objects.map((obj) => (
                  <tr
                    key={obj.id}
                    className="hover:bg-cyan-500/[0.03] transition-colors group"
                  >
                    {/* ID */}
                    <td className="py-2 px-3 font-mono text-[10px] text-center text-slate-500">
                      #{obj.id}
                    </td>

                    {/* Object Label */}
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={obj.label}
                        onChange={(e) =>
                          onUpdateObject(obj.id, { label: e.target.value })
                        }
                        placeholder="Label"
                        className="w-full bg-[#0A0B0E] hover:bg-slate-900 border border-white/10 focus:border-cyan-500 rounded px-1.5 py-0.5 text-[11px] text-slate-200 placeholder-slate-600 focus:outline-none transition-all font-mono"
                      />
                    </td>

                    {/* Material Dropdown */}
                    <td className="py-1.5 px-2">
                      <select
                        value={obj.material}
                        onChange={(e) =>
                          onUpdateObject(obj.id, {
                            material: e.target.value as MaterialType,
                          })
                        }
                        className={`w-full bg-[#0A0B0E] hover:bg-slate-900 border border-white/10 focus:border-cyan-500 rounded px-1.5 py-0.5 text-[11px] focus:outline-none font-mono font-semibold transition-all ${
                          MATERIAL_BADGE_CLASSES[obj.material] ||
                          MATERIAL_BADGE_CLASSES.UNKNOWN
                        }`}
                      >
                        {MATERIAL_OPTIONS.map((mat) => (
                          <option key={mat} value={mat} className="bg-[#0A0B0E] text-slate-200">
                            {mat}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Confidence */}
                    <td className="py-1.5 px-2">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="1"
                          value={obj.confidence}
                          onChange={(e) =>
                            onUpdateObject(obj.id, {
                              confidence: Math.max(0, Math.min(1, parseFloat(e.target.value) || 0)),
                            })
                          }
                          className="w-12 bg-[#0A0B0E] hover:bg-slate-900 border border-white/10 focus:border-cyan-500 rounded px-1 py-0.5 text-[11px] text-slate-200 font-mono focus:outline-none text-center transition-all"
                        />
                        <span className="text-[10px] text-slate-500 font-mono">
                          {Math.round(obj.confidence * 100)}%
                        </span>
                      </div>
                    </td>

                    {/* BBox Inputs [xmin, ymin, xmax, ymax] */}
                    <td className="py-1.5 px-2">
                      <div className="grid grid-cols-4 gap-0.5 font-mono text-[10px]">
                        <div>
                          <input
                            type="number"
                            min="0"
                            max="1000"
                            value={obj.bbox[0]}
                            title="XMin"
                            onChange={(e) =>
                              handleBboxChange(obj.id, 0, e.target.value, obj.bbox)
                            }
                            className="w-full bg-[#0A0B0E] hover:bg-slate-900 border border-white/10 focus:border-cyan-500 rounded px-1 py-0.5 text-center text-slate-200 focus:outline-none transition-all"
                          />
                        </div>
                        <div>
                          <input
                            type="number"
                            min="0"
                            max="1000"
                            value={obj.bbox[1]}
                            title="YMin"
                            onChange={(e) =>
                              handleBboxChange(obj.id, 1, e.target.value, obj.bbox)
                            }
                            className="w-full bg-[#0A0B0E] hover:bg-slate-900 border border-white/10 focus:border-cyan-500 rounded px-1 py-0.5 text-center text-slate-200 focus:outline-none transition-all"
                          />
                        </div>
                        <div>
                          <input
                            type="number"
                            min="0"
                            max="1000"
                            value={obj.bbox[2]}
                            title="XMax"
                            onChange={(e) =>
                              handleBboxChange(obj.id, 2, e.target.value, obj.bbox)
                            }
                            className="w-full bg-[#0A0B0E] hover:bg-slate-900 border border-white/10 focus:border-cyan-500 rounded px-1 py-0.5 text-center text-slate-200 focus:outline-none transition-all"
                          />
                        </div>
                        <div>
                          <input
                            type="number"
                            min="0"
                            max="1000"
                            value={obj.bbox[3]}
                            title="YMax"
                            onChange={(e) =>
                              handleBboxChange(obj.id, 3, e.target.value, obj.bbox)
                            }
                            className="w-full bg-[#0A0B0E] hover:bg-slate-900 border border-white/10 focus:border-cyan-500 rounded px-1 py-0.5 text-center text-slate-200 focus:outline-none transition-all"
                          />
                        </div>
                      </div>
                    </td>

                    {/* Short Description */}
                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={obj.description}
                        onChange={(e) =>
                          onUpdateObject(obj.id, { description: e.target.value })
                        }
                        placeholder="Short description..."
                        className="w-full bg-[#0A0B0E] hover:bg-slate-900 border border-white/10 focus:border-cyan-500 rounded px-1.5 py-0.5 text-[11px] text-slate-300 placeholder-slate-600 focus:outline-none transition-all font-mono"
                      />
                    </td>

                    {/* Delete Action */}
                    <td className="py-1.5 px-3 text-center">
                      <button
                        onClick={() => onDeleteObject(obj.id)}
                        className="p-1 hover:bg-red-500/20 text-slate-500 hover:text-red-400 rounded transition-all flex-shrink-0 mx-auto"
                        title="Delete object"
                      >
                        <Trash2 size={11} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
