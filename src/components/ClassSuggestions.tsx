/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Tag, Check, X, Edit2, Plus, Sparkles } from "lucide-react";

interface ClassSuggestionsProps {
  suggestions: string[];
  activeClasses: string[];
  onAccept: (cls: string) => void;
  onReject: (cls: string) => void;
  onAddCustomClass: (cls: string) => void;
  onRemoveActive: (cls: string) => void;
}

export const ClassSuggestions: React.FC<ClassSuggestionsProps> = ({
  suggestions,
  activeClasses,
  onAccept,
  onReject,
  onAddCustomClass,
  onRemoveActive,
}) => {
  const [customInput, setCustomInput] = useState("");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (customInput.trim()) {
      onAddCustomClass(customInput.trim());
      setCustomInput("");
    }
  };

  const handleStartEdit = (index: number, val: string) => {
    setEditingIndex(index);
    setEditValue(val);
  };

  const handleSaveEdit = (index: number, originalVal: string) => {
    if (editValue.trim() && editValue.trim() !== originalVal) {
      onReject(originalVal); // remove old suggestion
      onAccept(editValue.trim()); // accept edited
    }
    setEditingIndex(null);
  };

  return (
    <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-3.5 space-y-3.5">
      {/* Title */}
      <div className="flex items-center gap-2 text-slate-200">
        <Sparkles size={14} className="text-cyan-400" />
        <h3 className="font-bold text-xs uppercase tracking-wider text-slate-300">Suggested Classes</h3>
      </div>

      {/* Suggested Classes from Gemini */}
      {suggestions.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">AI Suggestions (Click ✓ to accept):</p>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((cls, idx) => {
              const isEditing = editingIndex === idx;
              return (
                <div
                  key={`${cls}-${idx}`}
                  className="flex items-center gap-1 px-2 py-0.5 bg-amber-500/10 border border-amber-500/20 hover:border-amber-500/40 rounded text-[11px] text-amber-200 transition-colors"
                >
                  {isEditing ? (
                    <input
                      type="text"
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onBlur={() => handleSaveEdit(idx, cls)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveEdit(idx, cls);
                      }}
                      className="bg-[#0A0B0E] text-amber-200 px-1 border-b border-amber-500 focus:outline-none w-16"
                      autoFocus
                    />
                  ) : (
                    <span className="font-medium">{cls}</span>
                  )}

                  <div className="flex items-center gap-1 border-l border-amber-500/20 pl-1 ml-1.5">
                    {!isEditing && (
                      <button
                        onClick={() => handleStartEdit(idx, cls)}
                        className="hover:text-amber-300 p-0.5"
                        title="Edit suggestion"
                      >
                        <Edit2 size={10} />
                      </button>
                    )}
                    <button
                      onClick={() => onAccept(cls)}
                      className="hover:text-emerald-400 p-0.5 text-emerald-500/80"
                      title="Accept suggestion"
                    >
                      <Check size={10} />
                    </button>
                    <button
                      onClick={() => onReject(cls)}
                      className="hover:text-red-400 p-0.5 text-red-500/80"
                      title="Dismiss"
                    >
                      <X size={10} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Dataset Classes (to be used in YOLO classes.txt) */}
      <div className="space-y-1.5">
        <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Active Dataset Classes ({activeClasses.length}):</p>
        {activeClasses.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {activeClasses.map((cls) => (
              <span
                key={cls}
                className="flex items-center gap-1 px-2 py-0.5 bg-cyan-500/10 border border-cyan-500/20 rounded text-[11px] text-cyan-200 font-semibold"
              >
                <Tag size={9} className="mr-0.5" />
                {cls}
                <button
                  onClick={() => onRemoveActive(cls)}
                  className="hover:bg-cyan-900/40 hover:text-red-400 p-0.5 rounded transition-colors ml-1"
                  title="Remove from active classes"
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[10px] text-slate-600 italic">No classes in dataset yet. Add classes to structure YOLO exports.</p>
        )}
      </div>

      {/* Manual Class Addition */}
      <form onSubmit={handleAddCustom} className="flex gap-1.5 pt-1 border-t border-white/5">
        <input
          type="text"
          value={customInput}
          onChange={(e) => setCustomInput(e.target.value)}
          placeholder="Add custom class..."
          className="flex-1 bg-[#0A0B0E] border border-white/10 rounded px-2 py-1 text-[11px] text-slate-200 placeholder-slate-600 focus:outline-none focus:border-cyan-500 transition-colors"
        />
        <button
          type="submit"
          disabled={!customInput.trim()}
          className="bg-cyan-600 hover:bg-cyan-500 disabled:bg-[#12141A] disabled:text-slate-600 px-2.5 py-1 rounded text-[11px] font-semibold text-white transition-colors flex items-center gap-1"
        >
          <Plus size={12} />
          Add
        </button>
      </form>
    </div>
  );
};
