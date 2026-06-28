/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import {
  Image as ImageIcon,
  Tag,
  Download,
  Play,
  AlertCircle,
  CheckCircle,
  RefreshCw,
  Sparkles,
  Info,
  Maximize2,
  FileJson,
  FileSpreadsheet,
  Cpu,
  X,
  ArrowLeft,
  ArrowRight,
  Undo2,
  Redo2,
  Trash2,
  Search,
  Plus,
  FolderOpen,
  FolderPlus,
  Layout,
  SlidersHorizontal,
  CheckSquare,
  AlertOctagon,
} from "lucide-react";
import { ImageDropzone } from "./components/ImageDropzone.js";
import { ClassSuggestions } from "./components/ClassSuggestions.js";
import { AnnotationsTable } from "./components/AnnotationsTable.js";
import { InteractiveAnnotator } from "./components/InteractiveAnnotator.js";
import { ProjectStatsDashboard } from "./components/ProjectStatsDashboard.js";
import { ActiveImageFile, AnnotatedObject, MaterialType, Project, ProjectImage, ProjectStats } from "./types.js";

export default function App() {
  // Dual workspace modes
  const [workspaceMode, setWorkspaceMode] = useState<"project" | "sandbox">("project");

  // --- SANDBOX SINGLE-IMAGE STATE (ORIGINAL) ---
  const [sandboxImageFiles, setSandboxImageFiles] = useState<ActiveImageFile[]>([]);
  const [sandboxActiveImageId, setSandboxActiveImageId] = useState<string | null>(null);
  const [sandboxActiveClasses, setSandboxActiveClasses] = useState<string[]>([]);
  const [sandboxIsReRendering, setSandboxIsReRendering] = useState(false);
  const [sandboxCacheBuster, setSandboxCacheBuster] = useState<number>(Date.now());
  const [sandboxExportModalContent, setSandboxExportModalContent] = useState<{
    title: string;
    files: { name: string; content: string }[];
  } | null>(null);

  // --- NEW DATASET PROJECT MODE STATE ---
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [projectsList, setProjectsList] = useState<Project[]>([]);
  const [newProjectName, setNewProjectName] = useState("");
  const [projectStats, setProjectStats] = useState<ProjectStats | null>(null);
  const [projectSearchQuery, setProjectSearchQuery] = useState("");
  const [projectStatusFilter, setProjectStatusFilter] = useState<string>("All");
  const [projectMaterialFilter, setProjectMaterialFilter] = useState<string>("All");
  const [activeProjectIdImageId, setActiveProjectIdImageId] = useState<string | null>(null);
  const [customClassesText, setCustomClassesText] = useState("plastic_bottle, aluminum_can, cardboard_box");

  // History stack for current active image
  const [editHistory, setEditHistory] = useState<AnnotatedObject[][]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  // General references and UI variables
  const [cacheBuster, setCacheBuster] = useState<number>(Date.now());
  const [selectedBoxId, setSelectedBoxId] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState({ current: 0, total: 0, isUploading: false });
  const folderInputRef = useRef<HTMLInputElement>(null);
  const multiFileInputRef = useRef<HTMLInputElement>(null);

  // --- EFFECTS FOR INITIALIZATION ---
  useEffect(() => {
    // List all available projects on mount
    fetchProjects();
  }, []);

  const fetchProjects = async () => {
    try {
      const res = await fetch("/api/projects");
      const data = await res.json();
      if (data.success && data.projects) {
        setProjectsList(data.projects);
        // Automatically select the first project if found and nothing loaded yet
        if (data.projects.length > 0 && !currentProject) {
          loadProject(data.projects[0].id);
        }
      }
    } catch (err) {
      console.error("Error fetching projects list:", err);
    }
  };

  const createProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;

    try {
      const res = await fetch("/api/project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newProjectName }),
      });
      const data = await res.json();
      if (data.success && data.project) {
        setCurrentProject(data.project);
        setNewProjectName("");
        fetchProjects();
        loadProject(data.project.id);
      }
    } catch (err) {
      console.error("Error creating project:", err);
    }
  };

  const loadProject = async (projectId: string) => {
    try {
      const res = await fetch(`/api/project/${projectId}`);
      const data = await res.json();
      if (data.success && data.project) {
        setCurrentProject(data.project);
        
        // Find an image to mark active if none
        const imgIds = Object.keys(data.project.images);
        if (imgIds.length > 0) {
          setActiveProjectIdImageId(data.project.activeImageId || imgIds[0]);
        } else {
          setActiveProjectIdImageId(null);
        }

        // Fetch stats
        const statsRes = await fetch(`/api/project/${projectId}/stats`);
        const statsData = await statsRes.json();
        if (statsData.success && statsData.stats) {
          setProjectStats(statsData.stats);
        }
      }
    } catch (err) {
      console.error("Error loading project:", err);
    }
  };

  // Sync edit history stack when active image loads or updates
  const activeProjImage = currentProject?.images && activeProjectIdImageId 
    ? currentProject.images[activeProjectIdImageId] 
    : null;

  useEffect(() => {
    if (activeProjImage) {
      // Load current annotations as the origin point of history
      setEditHistory([activeProjImage.annotations]);
      setHistoryIndex(0);
      setSelectedBoxId(null);
    } else {
      setEditHistory([]);
      setHistoryIndex(-1);
      setSelectedBoxId(null);
    }
  }, [activeProjectIdImageId]);

  // --- PROJECT POLLING (Background updates for running AI queue) ---
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;

    const hasActiveQueueJobs = () => {
      if (!currentProject) return false;
      return (Object.values(currentProject.images) as ProjectImage[]).some(
        (img) => img.status === "Waiting" || img.status === "Gemini Processing" || img.status === "Rendering"
      );
    };

    if (currentProject && hasActiveQueueJobs()) {
      interval = setInterval(async () => {
        try {
          const res = await fetch(`/api/project/${currentProject.id}`);
          const data = await res.json();
          if (data.success && data.project) {
            // Merge metadata changes without blowing away user edits if the user is typing
            // But we should replace fully when and only when image goes to Review Ready.
            setCurrentProject((prev) => {
              if (!prev) return data.project;
              // Loop images and update statuses
              const updatedImages = { ...prev.images };
              Object.keys(data.project.images).forEach((key) => {
                const fresh = data.project.images[key];
                const old = prev.images[key];
                if (!old || old.status !== fresh.status || fresh.status === "Review Ready") {
                  updatedImages[key] = fresh;
                }
              });
              return {
                ...data.project,
                images: updatedImages,
              };
            });
          }

          const statsRes = await fetch(`/api/project/${currentProject.id}/stats`);
          const statsData = await statsRes.json();
          if (statsData.success && statsData.stats) {
            setProjectStats(statsData.stats);
          }
        } catch (err) {
          console.error("Error polling project queue:", err);
        }
      }, 2000);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [currentProject?.id, currentProject?.images]);

  // --- KEYBOARD SHORTCUTS LISTENER ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore shortcuts if writing in text area, inputs, or selections
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
        return;
      }

      if (workspaceMode !== "project" || !currentProject || !activeProjectIdImageId) {
        return;
      }

      const key = e.key.toLowerCase();

      // 'a' key: Approve active image
      if (key === "a") {
        e.preventDefault();
        handleApproveImage();
      }

      // 'r' key: Reject active image
      else if (key === "r") {
        e.preventDefault();
        handleRejectImage();
      }

      // 'delete' key: Delete active selected bounding box
      else if (e.key === "Delete" && selectedBoxId !== null && activeProjImage) {
        e.preventDefault();
        const nextAnn = activeProjImage.annotations.filter((b) => b.id !== selectedBoxId);
        saveAnnotations(nextAnn);
        setSelectedBoxId(null);
      }

      // 'ArrowRight' key: Go to next image in list
      else if (e.key === "ArrowRight") {
        e.preventDefault();
        loadRelativeImage(1);
      }

      // 'ArrowLeft' key: Go to prev image in list
      else if (e.key === "ArrowLeft") {
        e.preventDefault();
        loadRelativeImage(-1);
      }

      // Ctrl + Z: Undo
      else if (e.ctrlKey && key === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      }

      // Ctrl + Shift + Z / Ctrl + Y: Redo
      else if ((e.ctrlKey && e.shiftKey && key === "z") || (e.ctrlKey && key === "y")) {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentProject, activeProjectIdImageId, selectedBoxId, editHistory, historyIndex, workspaceMode]);

  // --- ACTIONS FOR EDITING AND REVIEW ---

  const saveAnnotations = async (newAnn: AnnotatedObject[], pushHistory = true) => {
    if (!currentProject || !activeProjectIdImageId) return;

    // 1. Immediately update local UI state so canvas is instant with zero lag!
    setCurrentProject((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        images: {
          ...prev.images,
          [activeProjectIdImageId]: {
            ...prev.images[activeProjectIdImageId],
            annotations: newAnn,
          },
        },
      };
    });

    // 2. Manage history stack
    if (pushHistory) {
      const nextHistory = editHistory.slice(0, historyIndex + 1);
      setEditHistory([...nextHistory, newAnn]);
      setHistoryIndex(nextHistory.length);
    }

    // 3. API Call to save to backend (which runs re-render overlay)
    try {
      const res = await fetch(`/api/project/${currentProject.id}/image/${activeProjectIdImageId}/annotations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ annotations: newAnn }),
      });
      const data = await res.json();
      if (data.success && data.image) {
        setCacheBuster(Date.now());
      }
    } catch (err) {
      console.error("Auto save failed:", err);
    }
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const prevIndex = historyIndex - 1;
      setHistoryIndex(prevIndex);
      saveAnnotations(editHistory[prevIndex], false);
    }
  };

  const handleRedo = () => {
    if (historyIndex < editHistory.length - 1) {
      const nextIndex = historyIndex + 1;
      setHistoryIndex(nextIndex);
      saveAnnotations(editHistory[nextIndex], false);
    }
  };

  const handleApproveImage = async () => {
    if (!currentProject || !activeProjectIdImageId) return;
    try {
      const res = await fetch(`/api/project/${currentProject.id}/image/${activeProjectIdImageId}/approve`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.success && data.image) {
        // Load next relative image and update status
        loadProject(currentProject.id);
        loadRelativeImage(1);
      }
    } catch (err) {
      console.error("Approve image error:", err);
    }
  };

  const handleRejectImage = async () => {
    if (!currentProject || !activeProjectIdImageId) return;
    try {
      const res = await fetch(`/api/project/${currentProject.id}/image/${activeProjectIdImageId}/reject`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.success && data.image) {
        loadProject(currentProject.id);
        loadRelativeImage(1);
      }
    } catch (err) {
      console.error("Reject image error:", err);
    }
  };

  const handleSkipImage = async () => {
    if (!currentProject || !activeProjectIdImageId) return;
    try {
      const res = await fetch(`/api/project/${currentProject.id}/image/${activeProjectIdImageId}/skip`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.success && data.image) {
        loadProject(currentProject.id);
        loadRelativeImage(1);
      }
    } catch (err) {
      console.error("Skip image error:", err);
    }
  };

  const loadRelativeImage = (offset: number) => {
    if (!currentProject) return;
    const filtered = getFilteredImages();
    if (filtered.length <= 1) return;

    const currentIndex = filtered.findIndex((img) => img.id === activeProjectIdImageId);
    if (currentIndex === -1) return;

    let nextIndex = (currentIndex + offset) % filtered.length;
    if (nextIndex < 0) nextIndex = filtered.length - 1;

    setActiveProjectIdImageId(filtered[nextIndex].id);
    setCacheBuster(Date.now());
  };

  // --- FILTER AND SEARCH PIPELINE ---
  const getFilteredImages = (): ProjectImage[] => {
    if (!currentProject) return [];
    let list = Object.values(currentProject.images) as ProjectImage[];

    // Filter by search query (match filename, object label, material)
    if (projectSearchQuery.trim()) {
      const q = projectSearchQuery.toLowerCase();
      list = list.filter((img) => {
        const nameMatch = img.name.toLowerCase().includes(q);
        const objectMatch = img.annotations.some(
          (ann) => ann.label.toLowerCase().includes(q) || ann.material.toLowerCase().includes(q)
        );
        return nameMatch || objectMatch;
      });
    }

    // Filter by image status
    if (projectStatusFilter !== "All") {
      list = list.filter((img) => img.reviewStatus === projectStatusFilter);
    }

    // Filter by material content
    if (projectMaterialFilter !== "All") {
      list = list.filter((img) =>
        img.annotations.some((ann) => ann.material === projectMaterialFilter)
      );
    }

    return list;
  };

  // --- MULTIPLE FILE AND FOLDER INGESTION HANDLERS ---
  const handleUploadClick = () => {
    multiFileInputRef.current?.click();
  };

  const handleFolderUploadClick = () => {
    folderInputRef.current?.click();
  };

  const handleUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      uploadProjectFiles(Array.from(e.target.files));
    }
  };

  const uploadProjectFiles = async (files: File[]) => {
    if (!currentProject) return;
    
    // Filter supported formats
    const allowedExts = ["jpg", "jpeg", "png", "webp"];
    const valid = files.filter((f) => {
      const ext = f.name.split(".").pop()?.toLowerCase();
      return ext && allowedExts.includes(ext);
    });

    if (valid.length === 0) {
      alert("No valid images found in selection (supported: JPG, PNG, WEBP).");
      return;
    }

    setUploadProgress({ current: 0, total: valid.length, isUploading: true });

    // Upload files in sequential batches of 20 to safeguard connection limits
    const batchSize = 20;
    for (let i = 0; i < valid.length; i += batchSize) {
      const chunk = valid.slice(i, i + batchSize);
      const formData = new FormData();
      chunk.forEach((f) => formData.append("images", f));

      try {
        const res = await fetch(`/api/project/${currentProject.id}/upload`, {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (data.success && data.project) {
          setCurrentProject(data.project);
          
          // Select first if no active selected
          const activeIds = Object.keys(data.project.images);
          if (activeIds.length > 0 && !activeProjectIdImageId) {
            setActiveProjectIdImageId(activeIds[0]);
          }

          // Update stats
          const statsRes = await fetch(`/api/project/${currentProject.id}/stats`);
          const statsData = await statsRes.json();
          if (statsData.success && statsData.stats) {
            setProjectStats(statsData.stats);
          }
        }
      } catch (err) {
        console.error("Batch upload failed:", err);
      }

      setUploadProgress((prev) => ({
        ...prev,
        current: Math.min(prev.total, i + chunk.length),
      }));
    }

    setUploadProgress({ current: 0, total: 0, isUploading: false });
  };

  const triggerBatchAIEngine = async () => {
    if (!currentProject) return;
    try {
      const res = await fetch(`/api/project/${currentProject.id}/process`, { method: "POST" });
      const data = await res.json();
      if (data.success) {
        // Trigger visual processing feedback
        loadProject(currentProject.id);
      }
    } catch (err) {
      console.error("Trigger AI batch processing failed:", err);
    }
  };

  const handleExportZip = () => {
    if (!currentProject) return;
    const classesParam = encodeURIComponent(customClassesText);
    window.open(`/api/project/${currentProject.id}/export/zip?customClasses=${classesParam}`, "_blank");
  };

  // --- ORIGINAL SANDBOX SINGLE-IMAGE HANDLERS ---
  const handleSandboxImagesSelected = (files: File[]) => {
    const newFiles: ActiveImageFile[] = files.map((file) => ({
      id: Math.random().toString(36).substring(7),
      file,
      previewUrl: URL.createObjectURL(file),
      status: "idle",
    }));
    setSandboxImageFiles((prev) => [...prev, ...newFiles]);
    if (!sandboxActiveImageId) {
      setSandboxActiveImageId(newFiles[0].id);
    }
  };

  const handleSandboxRemoveImage = (id: string) => {
    setSandboxImageFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
    if (sandboxActiveImageId === id) {
      setSandboxActiveImageId(null);
    }
  };

  const handleSandboxRunAnnotation = async () => {
    const active = sandboxImageFiles.find((f) => f.id === sandboxActiveImageId);
    if (!active || active.status === "loading") return;

    setSandboxImageFiles((prev) =>
      prev.map((f) => (f.id === active.id ? { ...f, status: "loading", errorDetails: undefined } : f))
    );

    const formData = new FormData();
    formData.append("image", active.file);

    try {
      const res = await fetch("/api/annotate", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.details || "Annotation failed.");
      }

      const detectedLabels = data.annotations.map((obj: any) => obj.label);
      setSandboxActiveClasses((prev) => Array.from(new Set([...prev, ...detectedLabels])));

      setSandboxImageFiles((prev) =>
        prev.map((f) =>
          f.id === active.id
            ? {
                ...f,
                status: "success",
                session: {
                  sessionId: data.sessionId,
                  imageWidth: data.image_width,
                  imageHeight: data.image_height,
                  annotations: data.annotations,
                  suggestedClasses: data.suggested_classes,
                },
              }
            : f
        )
      );
      setSandboxCacheBuster(Date.now());
    } catch (err: any) {
      console.error(err);
      setSandboxImageFiles((prev) =>
        prev.map((f) => (f.id === active.id ? { ...f, status: "error", errorDetails: err?.message || "Failure." } : f))
      );
    }
  };

  const handleSandboxUpdateObject = (id: number, updated: Partial<AnnotatedObject>) => {
    setSandboxImageFiles((prev) =>
      prev.map((f) => {
        if (f.id === sandboxActiveImageId && f.session) {
          const updatedAnn = f.session.annotations.map((obj) => (obj.id === id ? { ...obj, ...updated } : obj));
          return { ...f, session: { ...f.session, annotations: updatedAnn } };
        }
        return f;
      })
    );
  };

  const handleSandboxDeleteObject = (id: number) => {
    setSandboxImageFiles((prev) =>
      prev.map((f) => {
        if (f.id === sandboxActiveImageId && f.session) {
          const filtered = f.session.annotations.filter((obj) => obj.id !== id);
          return { ...f, session: { ...f.session, annotations: filtered } };
        }
        return f;
      })
    );
  };

  const handleSandboxAddManual = () => {
    const active = sandboxImageFiles.find((f) => f.id === sandboxActiveImageId);
    if (!active?.session) return;
    const existing = active.session.annotations;
    const nextId = existing.length > 0 ? Math.max(...existing.map((o) => o.id)) + 1 : 1;
    const newObj: AnnotatedObject = {
      id: nextId,
      label: "New Object",
      material: "UNKNOWN",
      confidence: 1.0,
      bbox: [200, 200, 800, 800],
      description: "Manual coordinates.",
    };
    setSandboxImageFiles((prev) =>
      prev.map((f) => {
        if (f.id === active.id && f.session) {
          return { ...f, session: { ...f.session, annotations: [...f.session.annotations, newObj] } };
        }
        return f;
      })
    );
  };

  const handleSandboxSaveAndRender = async () => {
    const active = sandboxImageFiles.find((f) => f.id === sandboxActiveImageId);
    if (!active?.session) return;
    setSandboxIsReRendering(true);
    try {
      const res = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: active.session.sessionId, annotations: active.session.annotations }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed rendering.");
      setSandboxCacheBuster(Date.now());
    } catch (err: any) {
      alert("Error: " + err.message);
    } finally {
      setSandboxIsReRendering(false);
    }
  };

  const handleSandboxExport = async (format: "yolo" | "csv" | "json") => {
    const active = sandboxImageFiles.find((f) => f.id === sandboxActiveImageId);
    if (!active?.session) return;
    try {
      const res = await fetch(`/api/session/${active.session.sessionId}/export/${format}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customClasses: sandboxActiveClasses }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error("Failed.");

      if (format === "yolo") {
        const yaml = `nc: ${sandboxActiveClasses.length}\nnames:\n${sandboxActiveClasses.map((c, i) => `  ${i}: ${c}`).join("\n")}`;
        setSandboxExportModalContent({
          title: "YOLO Export Package",
          files: [
            { name: data.filename, content: data.content },
            { name: data.classesFilename, content: data.classesContent },
            { name: "dataset.yaml", content: yaml },
          ],
        });
      } else {
        const blob = new Blob([data.content], { type: format === "csv" ? "text/csv" : "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = data.filename;
        link.click();
        URL.revokeObjectURL(url);
      }
    } catch (err: any) {
      alert("Error: " + err.message);
    }
  };

  const getFilteredProjectList = getFilteredImages();

  return (
    <div className="min-h-screen bg-[#06080B] font-sans text-slate-200 selection:bg-cyan-500 selection:text-black pb-12 flex flex-col">
      {/* Header Bar */}
      <header className="h-16 border-b border-white/5 bg-[#0D0F14] shrink-0 sticky top-0 z-40">
        <div className="max-w-[1720px] mx-auto h-full px-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-cyan-500 rounded flex items-center justify-center text-black font-bold text-base tracking-tighter">
              VA
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white flex items-center gap-2">
                VisionAnnotate <span className="text-cyan-400">AI</span>
                <span className="text-[9px] font-mono bg-cyan-500/10 text-cyan-400 px-1.5 py-0.5 rounded border border-cyan-500/10">
                  v3.6-project
                </span>
              </h1>
              <p className="text-[10px] text-slate-500">
                Dataset-wide Spatial Annotation & Materials Engineering Studio
              </p>
            </div>
          </div>

          {/* Mode Switcher Segment & Project Switcher */}
          <div className="flex items-center gap-4">
            {workspaceMode === "project" && projectsList.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Active Project:</span>
                <select
                  value={currentProject?.id || ""}
                  onChange={(e) => loadProject(e.target.value)}
                  className="bg-[#12141A] border border-white/10 rounded px-2.5 py-1 text-xs text-cyan-400 font-medium focus:outline-none focus:border-cyan-500"
                >
                  {projectsList.map((p) => (
                    <option key={p.id} value={p.id} className="text-slate-200">
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="bg-[#12141A] p-0.5 rounded border border-white/10 flex items-center">
              <button
                onClick={() => setWorkspaceMode("project")}
                className={`px-3 py-1 text-xs rounded transition-all font-semibold flex items-center gap-1.5 ${
                  workspaceMode === "project" ? "bg-cyan-600 text-black shadow" : "text-slate-400 hover:text-white"
                }`}
              >
                <Layout size={12} />
                Project Workspace
              </button>
              <button
                onClick={() => setWorkspaceMode("sandbox")}
                className={`px-3 py-1 text-xs rounded transition-all font-semibold flex items-center gap-1.5 ${
                  workspaceMode === "sandbox" ? "bg-cyan-600 text-black shadow" : "text-slate-400 hover:text-white"
                }`}
              >
                <Sparkles size={12} />
                Quick Sandbox
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* --- WORKSPACE 1: DATASET PROJECT MODE --- */}
      {workspaceMode === "project" && (
        <div className="flex-1 flex flex-col">
          {/* If no project created, show onboarding screen */}
          {!currentProject ? (
            <div className="max-w-md mx-auto my-auto p-8 bg-[#0D0F14] border border-white/5 rounded-2xl text-center space-y-6">
              <div className="w-14 h-14 bg-cyan-500/10 text-cyan-400 rounded-full flex items-center justify-center border border-cyan-500/15 mx-auto">
                <FolderPlus size={28} />
              </div>
              <div className="space-y-2">
                <h2 className="text-base font-bold text-slate-100">Welcome to Project Workspace Mode</h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Start dataset-wide machine learning annotations with continuous folder ingestion, automated queues, real-time analytics, and human review.
                </p>
              </div>

              <form onSubmit={createProject} className="space-y-3">
                <input
                  type="text"
                  placeholder="e.g. Plastic Ingestion Dataset v1"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  className="w-full bg-[#12141A] border border-white/10 focus:border-cyan-500 rounded-lg px-4 py-2.5 text-xs focus:outline-none transition-all text-center"
                />
                <button
                  type="submit"
                  className="w-full bg-cyan-600 hover:bg-cyan-500 text-black font-bold py-2 rounded-lg text-xs transition-colors shadow-lg shadow-cyan-500/5"
                >
                  Create & Initialize Project
                </button>
              </form>
            </div>
          ) : (
            <div className="flex flex-col flex-1">
              {/* Overall Project Progress Bar Banner */}
              <div className="bg-[#12141A] border-b border-white/5 py-2.5 px-5 flex items-center justify-between text-xs font-mono">
                {projectStats ? (
                  <div className="flex items-center gap-4 w-full justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 font-bold uppercase text-[10px]">Queue Progress:</span>
                      <span className="text-slate-200">
                        {projectStats.reviewedImages} / {projectStats.totalImages} Images Completed 
                        ({projectStats.totalImages > 0 ? Math.round((projectStats.reviewedImages / projectStats.totalImages) * 100) : 0}%)
                      </span>
                    </div>

                    {/* Progress visual line indicator */}
                    <div className="flex-1 max-w-lg h-2 bg-slate-900 rounded-full overflow-hidden border border-white/5 mx-4">
                      <div
                        style={{
                          width: `${projectStats.totalImages > 0 ? (projectStats.reviewedImages / projectStats.totalImages) * 100 : 0}%`,
                        }}
                        className="h-full bg-cyan-500 rounded-full transition-all duration-300"
                      />
                    </div>

                    <div className="text-slate-400">
                      <span>Est. Process Time Left: </span>
                      <span className="text-cyan-400 font-bold">
                        {Math.max(0, (projectStats.totalImages - projectStats.reviewedImages) * 4)} seconds
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-500">Calculating stats...</p>
                )}
              </div>

              {/* Main Core Columns Grid */}
              <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 px-5 mt-5 max-w-[1720px] mx-auto w-full">
                {/* 1. Left Sidebar: Folder uploads and queue list */}
                <section className="lg:col-span-3 space-y-4 flex flex-col max-h-[82vh]">
                  {/* File Upload buttons */}
                  <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-4 space-y-3 shrink-0">
                    <div className="flex items-center justify-between border-b border-white/5 pb-2">
                      <h2 className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Continuous Dataset Ingest
                      </h2>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={handleUploadClick}
                        className="flex items-center justify-center gap-1.5 bg-[#12141A] hover:bg-slate-800 text-[11px] text-slate-300 font-semibold py-2 px-3 border border-white/10 rounded transition-colors"
                      >
                        <Plus size={13} />
                        Upload Files
                      </button>
                      <button
                        onClick={handleFolderUploadClick}
                        className="flex items-center justify-center gap-1.5 bg-[#12141A] hover:bg-slate-800 text-[11px] text-slate-300 font-semibold py-2 px-3 border border-white/10 rounded transition-colors"
                      >
                        <FolderPlus size={13} className="text-cyan-400" />
                        Upload Folder
                      </button>
                    </div>

                    {/* Hidden Native File Inputs */}
                    <input
                      ref={multiFileInputRef}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp,image/jpg"
                      onChange={handleUploadChange}
                      className="hidden"
                    />
                    <input
                      ref={folderInputRef}
                      type="file"
                      multiple
                      {...{ webkitdirectory: "", directory: "" }}
                      onChange={handleUploadChange}
                      className="hidden"
                    />

                    {/* Background Progress Meter */}
                    {uploadProgress.isUploading && (
                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-cyan-400 animate-pulse font-semibold">Uploading batch...</span>
                          <span className="text-slate-500">{uploadProgress.current} / {uploadProgress.total}</span>
                        </div>
                        <div className="w-full h-1 bg-slate-950 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${(uploadProgress.current / uploadProgress.total) * 100}%` }}
                            className="h-full bg-cyan-400 rounded-full transition-all duration-150"
                          />
                        </div>
                      </div>
                    )}

                    {/* AI Trigger Worker Pool button */}
                    <button
                      onClick={triggerBatchAIEngine}
                      className="w-full flex items-center justify-center gap-2 bg-cyan-600 hover:bg-cyan-500 text-black text-xs font-bold py-2 rounded shadow transition-all"
                    >
                      <Play size={12} className="fill-black" />
                      Run AI Batch Processing (x3 Pool)
                    </button>
                  </div>

                  {/* Search and Filters */}
                  <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-3 space-y-2.5 shrink-0">
                    <div className="relative">
                      <Search size={13} className="absolute left-2.5 top-2.5 text-slate-500" />
                      <input
                        type="text"
                        placeholder="Search name, objects, materials..."
                        value={projectSearchQuery}
                        onChange={(e) => setProjectSearchQuery(e.target.value)}
                        className="w-full bg-[#12141A] border border-white/5 hover:border-white/15 focus:border-cyan-500 text-[11px] rounded pl-8 pr-3 py-1.5 focus:outline-none transition-all placeholder-slate-600 font-mono"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
                      <div>
                        <span className="text-[8px] uppercase tracking-wider text-slate-500 font-bold block mb-1">Status</span>
                        <select
                          value={projectStatusFilter}
                          onChange={(e) => setProjectStatusFilter(e.target.value)}
                          className="w-full bg-[#12141A] border border-white/10 rounded p-1 text-slate-300 focus:outline-none"
                        >
                          <option value="All">All Statuses</option>
                          <option value="Waiting">Waiting</option>
                          <option value="Needs Review">Needs Review</option>
                          <option value="Completed">AI Done</option>
                          <option value="Approved">Approved</option>
                        </select>
                      </div>
                      <div>
                        <span className="text-[8px] uppercase tracking-wider text-slate-500 font-bold block mb-1">Material</span>
                        <select
                          value={projectMaterialFilter}
                          onChange={(e) => setProjectMaterialFilter(e.target.value)}
                          className="w-full bg-[#12141A] border border-white/10 rounded p-1 text-slate-300 focus:outline-none"
                        >
                          <option value="All">All Materials</option>
                          <option value="PET">PET</option>
                          <option value="HDPE">HDPE</option>
                          <option value="PP">PP</option>
                          <option value="PVC">PVC</option>
                          <option value="LDPE">LDPE</option>
                          <option value="PS">PS</option>
                          <option value="OTHER">OTHER</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Scrollable image list queue */}
                  <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-3 space-y-2 flex-1 flex flex-col overflow-hidden">
                    <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 border-b border-white/5 pb-1.5 flex justify-between">
                      <span>Queue Ingestion List</span>
                      <span className="text-slate-500">{getFilteredProjectList.length} shown</span>
                    </h3>

                    {getFilteredProjectList.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center p-4 text-center space-y-2">
                        <SlidersHorizontal size={18} className="text-slate-600" />
                        <p className="text-[10px] text-slate-500">No images matching filters.</p>
                      </div>
                    ) : (
                      <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                        {getFilteredProjectList.map((img) => {
                          const isActive = img.id === activeProjectIdImageId;
                          let statusColor = "bg-slate-500/10 text-slate-400 border-slate-500/10";
                          if (img.status === "Gemini Processing") statusColor = "bg-cyan-500/10 text-cyan-400 border-cyan-500/20 animate-pulse";
                          if (img.status === "Rendering") statusColor = "bg-purple-500/10 text-purple-400 border-purple-500/20";
                          if (img.reviewStatus === "Needs Review") statusColor = "bg-rose-500/10 text-rose-400 border-rose-500/20";
                          if (img.reviewStatus === "Approved") statusColor = "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
                          if (img.reviewStatus === "Completed") statusColor = "bg-cyan-500/10 text-cyan-400 border-cyan-500/20";
                          if (img.status === "Failed") statusColor = "bg-red-500/10 text-red-400 border-red-500/20";

                          return (
                            <div
                              key={img.id}
                              onClick={() => {
                                setActiveProjectIdImageId(img.id);
                                setCacheBuster(Date.now());
                              }}
                              className={`flex items-center gap-2 p-2 rounded border cursor-pointer select-none transition-all ${
                                isActive ? "bg-cyan-500/[0.07] border-cyan-500/30" : "bg-[#0D0F14] border-white/5 hover:bg-white/5"
                              }`}
                            >
                              <div className="w-9 h-9 rounded bg-slate-900 border border-white/5 overflow-hidden shrink-0 flex items-center justify-center relative">
                                <img
                                  src={`/api/project/${currentProject.id}/image/${img.id}/original`}
                                  alt=""
                                  className="w-full h-full object-cover"
                                />
                                {isActive && (
                                  <div className="absolute inset-0 bg-cyan-500/10 ring-1 ring-cyan-500/50" />
                                )}
                              </div>

                              <div className="min-w-0 flex-1 leading-tight space-y-0.5">
                                <p className="text-[11px] font-medium text-slate-200 truncate font-mono">{img.name}</p>
                                <div className="flex items-center gap-1.5">
                                  <span className={`text-[8px] font-mono font-bold px-1 py-0.2 rounded border uppercase leading-none ${statusColor}`}>
                                    {img.reviewStatus === "Waiting" ? img.status : img.reviewStatus}
                                  </span>
                                  <span className="text-[8px] text-slate-500 font-mono">
                                    {img.annotations.length} objects
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>

                {/* 2. Center Column: Tactile canvas viewport, undo history and table */}
                <section className="lg:col-span-6 space-y-5 flex flex-col max-h-[82vh] overflow-y-auto pr-1">
                  {activeProjImage ? (
                    <div className="space-y-4">
                      {/* Active image header controls */}
                      <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-4 flex items-center justify-between shadow-md">
                        <div className="min-w-0">
                          <h2 className="text-xs font-bold text-slate-200 truncate flex items-center gap-1.5 font-mono">
                            <ImageIcon size={14} className="text-cyan-400" />
                            {activeProjImage.name}
                          </h2>
                          <p className="text-[9px] text-slate-500 font-mono mt-0.5">
                            SIZE: {activeProjImage.imageWidth} × {activeProjImage.imageHeight} px • ATTEMPTS: {activeProjImage.attempts}
                            {activeProjImage.reviewedBy && ` • REVIEWED BY ${activeProjImage.reviewedBy}`}
                          </p>
                        </div>

                        {/* Approved / Rejected / Skip buttons */}
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={handleApproveImage}
                            className="bg-emerald-600 hover:bg-emerald-500 text-black text-[11px] font-bold py-1 px-3 rounded flex items-center gap-1 transition-colors"
                            title="Approve (A)"
                          >
                            <CheckSquare size={12} />
                            Approve
                          </button>
                          <button
                            onClick={handleRejectImage}
                            className="bg-rose-600 hover:bg-rose-500 text-black text-[11px] font-bold py-1 px-3 rounded flex items-center gap-1 transition-colors"
                            title="Reject (R)"
                          >
                            <AlertOctagon size={12} />
                            Reject
                          </button>
                          <button
                            onClick={handleSkipImage}
                            className="bg-slate-700 hover:bg-slate-600 text-slate-200 text-[11px] font-bold py-1 px-3 rounded flex items-center gap-1 transition-colors"
                            title="Skip (Arrows)"
                          >
                            <ArrowRight size={12} />
                            Skip
                          </button>
                        </div>
                      </div>

                      {/* Viewports overlay selection */}
                      <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-4 space-y-3 shadow-md">
                        <div className="flex items-center justify-between border-b border-white/5 pb-2">
                          <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block flex items-center gap-1">
                            <SlidersHorizontal size={10} className="text-cyan-400" /> Tactile Annotation Canvas
                          </span>

                          {/* Historical Undo / Redo controls */}
                          <div className="flex items-center gap-1">
                            <button
                              onClick={handleUndo}
                              disabled={historyIndex <= 0}
                              className="p-1 hover:bg-white/5 border border-white/5 disabled:opacity-30 rounded text-slate-300"
                              title="Undo (Ctrl + Z)"
                            >
                              <Undo2 size={11} />
                            </button>
                            <button
                              onClick={handleRedo}
                              disabled={historyIndex >= editHistory.length - 1}
                              className="p-1 hover:bg-white/5 border border-white/5 disabled:opacity-30 rounded text-slate-300"
                              title="Redo (Ctrl + Shift + Z)"
                            >
                              <Redo2 size={11} />
                            </button>
                          </div>
                        </div>

                        {/* Responsive Interactive canvas overlay */}
                        <InteractiveAnnotator
                          imageUrl={`/api/project/${currentProject.id}/image/${activeProjImage.id}/original`}
                          annotations={activeProjImage.annotations}
                          onUpdateAnnotations={(newAnn) => saveAnnotations(newAnn)}
                          selectedId={selectedBoxId}
                          onSelectId={setSelectedBoxId}
                        />

                        {/* Tactile human label/material editor overlay */}
                        {(() => {
                          const selectedBox = activeProjImage?.annotations.find((ann) => ann.id === selectedBoxId);
                          if (!selectedBox) return null;
                          const fixedLabels = customClassesText
                            .split(",")
                            .map((c) => c.trim())
                            .filter(Boolean);

                          return (
                            <div className="bg-[#12141A] border border-cyan-500/20 rounded-lg p-3.5 space-y-3 shadow-md">
                              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                                <div className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                                  <h4 className="text-xs font-bold text-slate-200 font-mono">
                                    Quick Box Editor: Box #{selectedBox.id}
                                  </h4>
                                </div>
                                <button
                                  onClick={() => setSelectedBoxId(null)}
                                  className="text-slate-500 hover:text-white transition-colors"
                                >
                                  <X size={12} />
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {/* Object Label Input & Quick Set buttons */}
                                <div className="space-y-1.5">
                                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono block">
                                    Object Label
                                  </label>

                                  {fixedLabels.length > 0 && (
                                    <div className="space-y-1">
                                      <span className="text-[8px] text-slate-500 font-mono uppercase tracking-wider">
                                        Quick Apply Fixed Label:
                                      </span>
                                      <div className="flex flex-wrap gap-1">
                                        {fixedLabels.map((cls) => {
                                          const isCurrent = selectedBox.label === cls;
                                          return (
                                            <button
                                              key={cls}
                                              type="button"
                                              onClick={() => {
                                                const nextAnn = activeProjImage.annotations.map((obj) =>
                                                  obj.id === selectedBox.id ? { ...obj, label: cls } : obj
                                                );
                                                saveAnnotations(nextAnn);
                                              }}
                                              className={`text-[9px] px-2 py-0.5 rounded font-semibold font-mono border transition-all ${
                                                isCurrent
                                                  ? "bg-cyan-500 text-black border-cyan-400 shadow"
                                                  : "bg-[#1A1D23] text-slate-400 border-white/5 hover:bg-slate-800 hover:text-slate-200"
                                              }`}
                                            >
                                              {cls}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}

                                  <input
                                    type="text"
                                    value={selectedBox.label}
                                    onChange={(e) => {
                                      const nextAnn = activeProjImage.annotations.map((obj) =>
                                        obj.id === selectedBox.id ? { ...obj, label: e.target.value } : obj
                                      );
                                      saveAnnotations(nextAnn);
                                    }}
                                    placeholder="Type custom label..."
                                    className="w-full bg-[#0A0B0E] border border-white/10 focus:border-cyan-500 rounded px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none font-mono"
                                  />
                                </div>

                                {/* Material Dropdown & Quick Set buttons */}
                                <div className="space-y-1.5">
                                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider font-mono block">
                                    Material Type
                                  </label>

                                  <div className="space-y-1">
                                    <span className="text-[8px] text-slate-500 font-mono uppercase tracking-wider">
                                      Quick Apply Material:
                                    </span>
                                    <div className="flex flex-wrap gap-1">
                                      {["PET", "HDPE", "PP", "PVC", "LDPE", "PS", "OTHER", "UNKNOWN"].map((mat) => {
                                        const isCurrent = selectedBox.material === mat;
                                        return (
                                          <button
                                            key={mat}
                                            type="button"
                                            onClick={() => {
                                              const nextAnn = activeProjImage.annotations.map((obj) =>
                                                obj.id === selectedBox.id ? { ...obj, material: mat as any } : obj
                                              );
                                              saveAnnotations(nextAnn);
                                            }}
                                            className={`text-[9px] px-1.5 py-0.5 rounded font-bold font-mono border transition-all ${
                                              isCurrent
                                                ? "bg-[#8B5CF6] text-white border-[#A78BFA] shadow"
                                                : "bg-[#1A1D23] text-slate-400 border-white/5 hover:bg-slate-800 hover:text-slate-200"
                                            }`}
                                          >
                                            {mat}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <select
                                    value={selectedBox.material}
                                    onChange={(e) => {
                                      const nextAnn = activeProjImage.annotations.map((obj) =>
                                        obj.id === selectedBox.id ? { ...obj, material: e.target.value as any } : obj
                                      );
                                      saveAnnotations(nextAnn);
                                    }}
                                    className="w-full bg-[#0A0B0E] border border-white/10 focus:border-cyan-500 rounded px-2 py-1 text-xs text-slate-200 focus:outline-none font-mono font-semibold"
                                  >
                                    {["PET", "HDPE", "PP", "PVC", "LDPE", "PS", "OTHER", "UNKNOWN"].map((mat) => (
                                      <option key={mat} value={mat}>
                                        {mat}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              <div className="flex items-center justify-between border-t border-white/5 pt-2 text-[10px] font-mono">
                                <div className="flex items-center gap-2 text-slate-500">
                                  <span>BBox Coordinates:</span>
                                  <span className="text-slate-300">
                                    [{selectedBox.bbox.join(", ")}]
                                  </span>
                                </div>
                                <button
                                  onClick={() => {
                                    const nextAnn = activeProjImage.annotations.filter((obj) => obj.id !== selectedBox.id);
                                    saveAnnotations(nextAnn);
                                    setSelectedBoxId(null);
                                  }}
                                  className="flex items-center gap-1 text-xs font-bold text-rose-400 hover:text-rose-300 px-2 py-1 bg-rose-950/20 hover:bg-rose-950/40 rounded border border-rose-900/30 transition-all"
                                >
                                  <Trash2 size={12} />
                                  Delete Box
                                </button>
                              </div>
                            </div>
                          );
                        })()}

                        <p className="text-[10px] text-slate-500 italic text-center pt-1 font-mono">
                          Tip: Click and drag empty space on the image to draw custom bounding boxes. Click a box to edit or adjust it.
                        </p>
                      </div>

                      {/* Bounding box list database table */}
                      <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-4 shadow-md">
                        <AnnotationsTable
                          objects={activeProjImage.annotations}
                          onUpdateObject={(id, updated) => {
                            const nextAnn = activeProjImage.annotations.map((obj) =>
                              obj.id === id ? { ...obj, ...updated } : obj
                            );
                            saveAnnotations(nextAnn);
                          }}
                          onDeleteObject={(id) => {
                            const nextAnn = activeProjImage.annotations.filter((obj) => obj.id !== id);
                            saveAnnotations(nextAnn);
                          }}
                          onAddManualObject={() => {
                            const existing = activeProjImage.annotations;
                            const nextId = existing.length > 0 ? Math.max(...existing.map((o) => o.id)) + 1 : 1;
                            const newObj: AnnotatedObject = {
                              id: nextId,
                              label: "New Object",
                              material: "UNKNOWN",
                              confidence: 1.0,
                              bbox: [200, 200, 800, 800],
                              description: "Manual annotation.",
                            };
                            saveAnnotations([...existing, newObj]);
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[#0D0F14]/30 border border-dashed border-white/10 rounded-lg p-16 text-center text-slate-500 flex flex-col items-center justify-center space-y-3 my-auto">
                      <ImageIcon size={28} className="text-slate-600" />
                      <h3 className="font-bold text-slate-300 text-xs uppercase tracking-wider">No Active Project Image</h3>
                      <p className="text-[10px] text-slate-500 leading-relaxed max-w-xs mx-auto">
                        Incorporate directories or files into the queue sidebar and select an image to render overlays.
                      </p>
                    </div>
                  )}
                </section>

                {/* 3. Right Sidebar: Live statistics dashboard & export controls */}
                <section className="lg:col-span-3 space-y-4 max-h-[82vh] overflow-y-auto pr-1">
                  {/* Live Statistics dashboard */}
                  {projectStats && <ProjectStatsDashboard stats={projectStats} />}

                  {/* Export and download panel */}
                  <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-4 space-y-3 shadow-md">
                    <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 border-b border-white/5 pb-1.5">
                      <Download size={12} className="text-cyan-400" /> Package & Export Dataset
                    </h4>

                    <div className="space-y-2">
                      <span className="text-[9px] uppercase font-bold text-slate-500 block mb-1">Dataset YOLO customClasses</span>
                      <input
                        type="text"
                        value={customClassesText}
                        onChange={(e) => setCustomClassesText(e.target.value)}
                        className="w-full bg-[#12141A] border border-white/10 rounded px-2 py-1.5 text-[11px] text-slate-200 font-mono focus:outline-none focus:border-cyan-500"
                        placeholder="class1, class2..."
                      />
                    </div>

                    <button
                      onClick={handleExportZip}
                      className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-black text-xs font-bold py-2 px-3 rounded shadow transition-all font-mono"
                    >
                      <Download size={12} />
                      VisionAnnotate_Project.zip
                    </button>
                    <p className="text-[9px] text-slate-500 leading-normal">
                      ZIP packager compiles CVAT/LabelStudio compliant image folders, YOLO classes, bounding box coordinates, metadata logs, CSV sheets, and stats.
                    </p>
                  </div>
                </section>
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- WORKSPACE 2: ORIGINAL QUICK SANDBOX MODE --- */}
      {workspaceMode === "sandbox" && (
        <main className="max-w-[1600px] mx-auto px-5 mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5 w-full flex-1">
          {/* Left: Quick Sandbox dropzone */}
          <section className="lg:col-span-3 space-y-4">
            <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-4 space-y-3.5">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <h2 className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Quick Sandbox Ingestion
                </h2>
                <span className="text-[9px] text-slate-500 font-mono">Sandbox upload</span>
              </div>
              <ImageDropzone
                imageFiles={sandboxImageFiles}
                onImagesSelected={handleSandboxImagesSelected}
                onRemoveImage={handleSandboxRemoveImage}
                onSelectActiveImage={(id) => {
                  setSandboxActiveImageId(id);
                  setSandboxCacheBuster(Date.now());
                }}
                activeImageId={sandboxActiveImageId}
              />
            </div>
          </section>

          {/* Center: Quick viewports, tables */}
          <section className="lg:col-span-6 space-y-5">
            {sandboxImageFiles.find((f) => f.id === sandboxActiveImageId) ? (
              (() => {
                const active = sandboxImageFiles.find((f) => f.id === sandboxActiveImageId)!;
                return (
                  <div className="space-y-5">
                    <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-4 space-y-4">
                      <div className="flex items-center justify-between border-b border-white/5 pb-3">
                        <div className="min-w-0">
                          <h2 className="text-xs font-bold text-slate-200 truncate flex items-center gap-1.5 font-mono">
                            <ImageIcon size={14} className="text-cyan-400" />
                            {active.file.name}
                          </h2>
                        </div>

                        <div>
                          {active.status === "idle" && (
                            <button
                              onClick={handleSandboxRunAnnotation}
                              className="flex items-center gap-1.5 bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-black px-3.5 py-1.5 rounded transition-all"
                            >
                              <Play size={12} className="fill-black" />
                              Run AI Sandbox Analysis
                            </button>
                          )}
                          {active.status === "loading" && (
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-cyan-400 bg-cyan-950/20 px-3 py-1.5 rounded border border-cyan-800/30">
                              <RefreshCw size={12} className="animate-spin" />
                              Gemini Parsing...
                            </span>
                          )}
                          {active.status === "success" && (
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 bg-emerald-950/20 px-3 py-1.5 rounded border border-emerald-800/30">
                              <CheckCircle size={12} />
                              Annotated
                            </span>
                          )}
                        </div>
                      </div>

                      {active.status === "error" && (
                        <div className="bg-red-950/20 border border-red-500/20 rounded p-3 flex items-start gap-2.5">
                          <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-[11px] font-bold text-red-200">Sandbox Error</p>
                            <p className="text-[10px] text-red-400/80 leading-normal">{active.errorDetails}</p>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block">Original Sandbox Image</span>
                          <div className="relative aspect-video bg-slate-900 rounded border border-white/5 flex items-center justify-center overflow-hidden">
                            <img src={active.previewUrl} alt="" className="max-h-full max-w-full object-contain" />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block flex items-center justify-between">
                            AI Output Viewport
                            {active.session && (
                              <a
                                href={`/api/session/${active.session.sessionId}/image/annotated?t=${sandboxCacheBuster}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[10px] text-slate-400 hover:text-cyan-400"
                              >
                                <Maximize2 size={9} /> Full size
                              </a>
                            )}
                          </span>
                          <div className="relative aspect-video bg-slate-900 rounded border border-white/5 flex items-center justify-center overflow-hidden">
                            {active.status === "success" && active.session ? (
                              <>
                                <img
                                  src={`/api/session/${active.session.sessionId}/image/annotated?t=${sandboxCacheBuster}`}
                                  alt=""
                                  className="max-h-full max-w-full object-contain"
                                />
                                {sandboxIsReRendering && (
                                  <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center space-y-1">
                                    <RefreshCw size={14} className="animate-spin text-cyan-400" />
                                  </div>
                                )}
                              </>
                            ) : (
                              <p className="text-[10px] text-slate-600">Pending AI parse execution.</p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {active.session && (
                      <div className="bg-[#0D0F14] border border-white/5 rounded-lg p-4 space-y-4">
                        <AnnotationsTable
                          objects={active.session.annotations}
                          onUpdateObject={handleSandboxUpdateObject}
                          onDeleteObject={handleSandboxDeleteObject}
                          onAddManualObject={handleSandboxAddManual}
                        />

                        <div className="flex justify-between border-t border-white/5 pt-4">
                          <button
                            onClick={handleSandboxSaveAndRender}
                            className="bg-[#1A1D23] border border-white/10 hover:bg-slate-800 text-xs font-semibold px-3 py-1.5 rounded text-slate-300"
                          >
                            Save Edits & Re-render Sandbox Image
                          </button>

                          <div className="flex gap-1.5">
                            <button
                              onClick={() => handleSandboxExport("yolo")}
                              className="bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/20 text-xs font-bold px-3 py-1.5 rounded"
                            >
                              YOLO Export
                            </button>
                            <button
                              onClick={() => handleSandboxExport("csv")}
                              className="bg-[#1A1D23] text-slate-300 border border-white/10 text-xs px-3 py-1.5 rounded"
                            >
                              CSV
                            </button>
                            <button
                              onClick={() => handleSandboxExport("json")}
                              className="bg-[#1A1D23] text-slate-300 border border-white/10 text-xs px-3 py-1.5 rounded"
                            >
                              JSON
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <div className="bg-[#0D0F14]/30 border border-dashed border-white/10 rounded-lg p-16 text-center text-slate-500 flex flex-col items-center justify-center space-y-2 my-auto">
                <ImageIcon size={24} />
                <p className="text-xs font-bold text-slate-300">No Sandbox Image Selected</p>
              </div>
            )}
          </section>

          {/* Right: Sandbox stats and suggestions */}
          <section className="lg:col-span-3 space-y-4">
            {/* Suggested Classes */}
            {sandboxImageFiles.find((f) => f.id === sandboxActiveImageId)?.session && (
              (() => {
                const active = sandboxImageFiles.find((f) => f.id === sandboxActiveImageId)!;
                return (
                  <ClassSuggestions
                    suggestions={active.session!.suggestedClasses}
                    activeClasses={sandboxActiveClasses}
                    onAccept={(cls) => {
                      setSandboxActiveClasses((prev) => Array.from(new Set([...prev, cls])));
                      setSandboxImageFiles((prev) =>
                        prev.map((f) =>
                          f.id === active.id && f.session
                            ? { ...f, session: { ...f.session, suggestedClasses: f.session.suggestedClasses.filter((s) => s !== cls) } }
                            : f
                        )
                      );
                    }}
                    onReject={(cls) => {
                      setSandboxImageFiles((prev) =>
                        prev.map((f) =>
                          f.id === active.id && f.session
                            ? { ...f, session: { ...f.session, suggestedClasses: f.session.suggestedClasses.filter((s) => s !== cls) } }
                            : f
                        )
                      );
                    }}
                    onAddCustomClass={(cls) => setSandboxActiveClasses((prev) => Array.from(new Set([...prev, cls])))}
                    onRemoveActive={(cls) => setSandboxActiveClasses((prev) => prev.filter((c) => c !== cls))}
                  />
                );
              })()
            )}
          </section>
        </main>
      )}

      {/* Export Modals */}
      {sandboxExportModalContent && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-[#0D0F14] border border-white/10 rounded-lg w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-4 bg-[#12141A] border-b border-white/5 flex justify-between items-center">
              <h3 className="font-bold text-slate-200 text-xs uppercase">{sandboxExportModalContent.title}</h3>
              <button onClick={() => setSandboxExportModalContent(null)} className="text-slate-500 hover:text-white">
                <X size={14} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto grid grid-cols-3 gap-3">
              {sandboxExportModalContent.files.map((file, idx) => (
                <div key={idx} className="bg-[#12141A] border border-white/5 p-3 rounded flex flex-col justify-between space-y-2">
                  <h4 className="text-[10px] font-mono font-bold text-slate-300 truncate">{file.name}</h4>
                  <pre className="text-[8px] font-mono text-slate-500 p-1 bg-black rounded max-h-24 overflow-x-auto">{file.content}</pre>
                  <button
                    onClick={() => {
                      const blob = new Blob([file.content], { type: "text/plain" });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = file.name;
                      link.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="w-full bg-cyan-600 hover:bg-cyan-500 text-black py-1 rounded text-[10px] font-bold"
                  >
                    Download
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
