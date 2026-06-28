/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { ProjectStats, MaterialType } from "../types.js";
import { BarChart3, Tag, Heart, ShieldAlert, CheckCircle, Database } from "lucide-react";

interface ProjectStatsDashboardProps {
  stats: ProjectStats;
}

const MATERIAL_COLORS: Record<MaterialType, string> = {
  PET: "bg-cyan-500",
  HDPE: "bg-amber-500",
  PVC: "bg-red-500",
  LDPE: "bg-orange-500",
  UNKNOWN: "bg-slate-600",
};

export const ProjectStatsDashboard: React.FC<ProjectStatsDashboardProps> = ({ stats }) => {
  const totalMats = (Object.values(stats.materialDistribution) as number[]).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-4">
      {/* Real-time Project KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-2 gap-3">
        {/* KPI: Images */}
        <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-3 flex items-center gap-3">
          <div className="p-2 bg-cyan-500/10 text-cyan-400 rounded-md border border-cyan-500/15">
            <Database size={16} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Images</p>
            <p className="text-sm font-bold text-slate-100 font-mono">{stats.totalImages}</p>
          </div>
        </div>

        {/* KPI: Total Objects */}
        <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-3 flex items-center gap-3">
          <div className="p-2 bg-purple-500/10 text-purple-400 rounded-md border border-purple-500/15">
            <Tag size={16} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Total Objects</p>
            <p className="text-sm font-bold text-slate-100 font-mono">{stats.totalObjects}</p>
          </div>
        </div>

        {/* KPI: Average Confidence */}
        <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-3 flex items-center gap-3">
          <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-md border border-emerald-500/15">
            <Heart size={16} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Avg Conf</p>
            <p className="text-sm font-bold text-slate-100 font-mono">
              {(stats.averageConfidence * 100).toFixed(1)}%
            </p>
          </div>
        </div>

        {/* KPI: Needs Review */}
        <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-3 flex items-center gap-3">
          <div className="p-2 bg-rose-500/10 text-rose-400 rounded-md border border-rose-500/15">
            <ShieldAlert size={16} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Needs Review</p>
            <p className="text-sm font-bold text-slate-100 font-mono">{stats.needsReviewImages}</p>
          </div>
        </div>
      </div>

      {/* Review Funnel Metrics */}
      <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-3 space-y-2">
        <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-white/5 pb-1.5">
          <CheckCircle size={11} className="text-cyan-400" /> Human Review Funnel
        </h4>
        <div className="grid grid-cols-3 gap-2 text-center text-[10px] font-semibold">
          <div className="bg-emerald-500/[0.04] rounded p-2 border border-emerald-500/10">
            <p className="text-emerald-400 text-[11px] font-mono">{stats.approvedImages}</p>
            <p className="text-slate-500 uppercase tracking-wider text-[8px] mt-0.5">Approved</p>
          </div>
          <div className="bg-slate-500/[0.04] rounded p-2 border border-slate-500/10">
            <p className="text-slate-300 text-[11px] font-mono">{stats.completedImages}</p>
            <p className="text-slate-500 uppercase tracking-wider text-[8px] mt-0.5">AI Done</p>
          </div>
          <div className="bg-rose-500/[0.04] rounded p-2 border border-rose-500/10">
            <p className="text-rose-400 text-[11px] font-mono">{stats.failedImages}</p>
            <p className="text-slate-500 uppercase tracking-wider text-[8px] mt-0.5">Failed</p>
          </div>
        </div>
      </div>

      {/* Material Distributions */}
      <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-4 space-y-3">
        <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-white/5 pb-1.5">
          <BarChart3 size={12} className="text-cyan-400" /> Material Distribution
        </h4>

        {totalMats === 0 ? (
          <p className="text-[10px] text-slate-500 text-center py-2">
            No detected materials to chart yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {(Object.keys(stats.materialDistribution) as MaterialType[]).map((material) => {
              const count = stats.materialDistribution[material] as number;
              const pct = totalMats > 0 ? (count / totalMats) * 100 : 0;

              return (
                <div key={material} className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="font-bold text-slate-300 uppercase">{material}</span>
                    <span className="text-slate-500">
                      {count} ({pct.toFixed(1)}%)
                    </span>
                  </div>
                  {/* Progress bar background */}
                  <div className="w-full h-2 bg-slate-900 border border-white/5 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${MATERIAL_COLORS[material]}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
