/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from "express";
import path from "path";
import multer from "multer";
import crypto from "crypto";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { AnnotationService } from "./src/backend/services/annotation_service.js";
import { ProjectService } from "./src/backend/services/project_service.js";
import { QueueService } from "./src/backend/services/queue_service.js";
import { BatchProcessor } from "./src/backend/services/batch_processor.js";
import { ReviewService } from "./src/backend/services/review_service.js";
import { StatisticsService } from "./src/backend/services/statistics_service.js";
import { ExportService } from "./src/backend/services/export_service.js";
import { GeminiService } from "./src/backend/services/gemini_service.js";
import { Renderer } from "./src/backend/services/renderer.js";

// Load environment variables
dotenv.config();

// Configure multer for memory storage
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 30 * 1024 * 1024, // 30MB max file size for batch operations
  },
});

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Middleware for body parsing
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));

  // Initialize Core Services with Dependency Injection
  const annotationService = new AnnotationService();
  const projectService = new ProjectService();
  const queueService = new QueueService();
  const geminiService = new GeminiService();
  const renderer = new Renderer();
  const batchProcessor = new BatchProcessor(projectService, queueService, geminiService, renderer);
  const reviewService = new ReviewService(projectService, renderer);
  const statisticsService = new StatisticsService(projectService);
  const exportService = new ExportService(projectService, statisticsService);

  // --- API ROUTES FIRST ---

  // Healthcheck endpoint
  app.get("/api/health", (req, res) => {
    res.json({ status: "healthy", timestamp: new Date().toISOString() });
  });

  // --- PROJECT MODE API ROUTES ---

  // Create a new project
  app.post("/api/project", (req, res) => {
    try {
      const { name } = req.body;
      const project = projectService.createProject(name);
      return res.json({ success: true, project });
    } catch (error: any) {
      console.error("Create project failed:", error);
      return res.status(500).json({ error: "Create project failed.", details: error.message });
    }
  });

  // List all projects
  app.get("/api/projects", (req, res) => {
    try {
      const projects = projectService.listProjects();
      return res.json({ success: true, projects });
    } catch (error: any) {
      console.error("List projects failed:", error);
      return res.status(500).json({ error: "List projects failed.", details: error.message });
    }
  });

  // Get project metadata and active state
  app.get("/api/project/:projectId", (req, res) => {
    try {
      const { projectId } = req.params;
      const project = projectService.getProject(projectId);
      if (!project) {
        return res.status(404).json({ error: "Project not found." });
      }
      return res.json({ success: true, project });
    } catch (error: any) {
      console.error("Get project failed:", error);
      return res.status(500).json({ error: "Get project failed.", details: error.message });
    }
  });

  // Upload multiple files/folders into project waitlist
  app.post("/api/project/:projectId/upload", (req, res, next) => {
    const uploadMiddleware = upload.array("images", 500);
    uploadMiddleware(req, res, async (err) => {
      if (err) {
        console.error("Multer file upload error:", err);
        return res.status(400).json({
          success: false,
          error: "Upload failed.",
          details: err.message || String(err),
        });
      }

      try {
        const { projectId } = req.params;
        const files = req.files as Express.Multer.File[];

        if (!files || files.length === 0) {
          return res.status(400).json({ success: false, error: "No image files provided." });
        }

        console.log(`Uploading ${files.length} images to project ${projectId}`);

        const uploadedImages = [];
        for (const file of files) {
          const allowedMimes = ["image/jpeg", "image/png", "image/webp", "image/jpg"];
          if (!allowedMimes.includes(file.mimetype)) {
            console.warn(`Skipping unsupported format: ${file.originalname} (${file.mimetype})`);
            continue;
          }

          const img = projectService.addImageToProject(
            projectId,
            file.originalname,
            file.buffer,
            file.mimetype
          );

          queueService.registerImage(img.id, "Waiting");
          uploadedImages.push(img);
        }

        const project = projectService.getProject(projectId);
        return res.json({
          success: true,
          message: `Successfully uploaded ${uploadedImages.length} images.`,
          uploaded: uploadedImages,
          project,
        });
      } catch (error: any) {
        console.error("Project upload failed:", error);
        return res.status(500).json({ success: false, error: "Upload process failed.", details: error.message });
      }
    });
  });

  // Trigger background batch annotation workers
  app.post("/api/project/:projectId/process", (req, res) => {
    try {
      const { projectId } = req.params;
      const project = projectService.getProject(projectId);
      if (!project) {
        return res.status(404).json({ error: "Project not found." });
      }

      // Start the batch processor in the background
      batchProcessor.start(projectId);

      return res.json({
        success: true,
        message: "Batch annotation processing started in the background.",
      });
    } catch (error: any) {
      console.error("Trigger batch processor failed:", error);
      return res.status(500).json({ error: "Batch processor failed to start.", details: error.message });
    }
  });

  // Get project live dashboard statistics
  app.get("/api/project/:projectId/stats", (req, res) => {
    try {
      const { projectId } = req.params;
      const stats = statisticsService.getProjectStats(projectId);
      return res.json({ success: true, stats });
    } catch (error: any) {
      console.error("Get project stats failed:", error);
      return res.status(500).json({ error: "Failed to load project stats.", details: error.message });
    }
  });

  // Save manual/coordinate changes on any image inside project (auto-renders on save)
  app.post("/api/project/:projectId/image/:imageId/annotations", async (req, res) => {
    try {
      const { projectId, imageId } = req.params;
      const { annotations } = req.body;

      if (!annotations || !Array.isArray(annotations)) {
        return res.status(400).json({ error: "Annotations array is missing or invalid." });
      }

      const updatedImage = await reviewService.updateAnnotations(projectId, imageId, annotations);
      return res.json({ success: true, image: updatedImage });
    } catch (error: any) {
      console.error("Update image annotations failed:", error);
      return res.status(500).json({ error: "Failed to update annotations.", details: error.message });
    }
  });

  // Human Review Action: Approve image status
  app.post("/api/project/:projectId/image/:imageId/approve", async (req, res) => {
    try {
      const { projectId, imageId } = req.params;
      const updatedImage = await reviewService.approveImage(projectId, imageId);
      return res.json({ success: true, image: updatedImage });
    } catch (error: any) {
      console.error("Approve image failed:", error);
      return res.status(500).json({ error: "Failed to approve image.", details: error.message });
    }
  });

  // Human Review Action: Reject image status
  app.post("/api/project/:projectId/image/:imageId/reject", async (req, res) => {
    try {
      const { projectId, imageId } = req.params;
      const updatedImage = await reviewService.rejectImage(projectId, imageId);
      return res.json({ success: true, image: updatedImage });
    } catch (error: any) {
      console.error("Reject image failed:", error);
      return res.status(500).json({ error: "Failed to reject image.", details: error.message });
    }
  });

  // Human Review Action: Skip image
  app.post("/api/project/:projectId/image/:imageId/skip", async (req, res) => {
    try {
      const { projectId, imageId } = req.params;
      const updatedImage = await reviewService.skipImage(projectId, imageId);
      return res.json({ success: true, image: updatedImage });
    } catch (error: any) {
      console.error("Skip image failed:", error);
      return res.status(500).json({ error: "Failed to skip image.", details: error.message });
    }
  });

  // Serve original uploaded image for a project
  app.get("/api/project/:projectId/image/:imageId/original", (req, res) => {
    const { imageId } = req.params;
    const buffer = projectService.getImageBuffer(imageId, "original");
    if (!buffer) {
      return res.status(404).json({ error: "Original image not found." });
    }
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(buffer);
  });

  // Serve annotated overlay rendering for a project
  app.get("/api/project/:projectId/image/:imageId/annotated", (req, res) => {
    const { imageId } = req.params;
    const buffer = projectService.getImageBuffer(imageId, "annotated");
    if (!buffer) {
      return res.status(404).json({ error: "Annotated rendering not found or pending." });
    }
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    return res.send(buffer);
  });

  // Export full project CVAT/LabelStudio dataset package as a ZIP
  app.get("/api/project/:projectId/export/zip", (req, res) => {
    try {
      const { projectId } = req.params;
      const { customClasses } = req.query;
      
      let classesArr: string[] = [];
      if (typeof customClasses === "string") {
        classesArr = classesArr = customClasses.split(",").map(c => c.trim()).filter(Boolean);
      }

      console.log(`Compiling ZIP archive dataset for project: ${projectId}`);
      const zipBuffer = exportService.exportProjectZip(projectId, classesArr);

      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename=VisionAnnotate_Project_${projectId}.zip`);
      return res.send(zipBuffer);
    } catch (error: any) {
      console.error("Export project zip failed:", error);
      return res.status(500).json({ error: "ZIP export failed.", details: error.message });
    }
  });

  // Run initial annotation on uploaded image
  app.post("/api/annotate", upload.single("image"), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No image file provided in request." });
      }

      const sessionId = crypto.randomUUID();
      const mimeType = req.file.mimetype;
      const buffer = req.file.buffer;

      console.log(`Starting annotation for session ${sessionId} (${mimeType}, ${buffer.length} bytes)`);

      // Create session and run Gemini
      const sessionData = await annotationService.createSession(sessionId, buffer, mimeType);

      return res.json({
        success: true,
        sessionId: sessionData.id,
        image_width: sessionData.imageWidth,
        image_height: sessionData.imageHeight,
        annotations: sessionData.annotations,
        suggested_classes: sessionData.suggestedClasses,
      });
    } catch (error: any) {
      console.error("Annotation API failed:", error);
      return res.status(500).json({
        error: "Annotation process failed.",
        details: error?.message || String(error),
      });
    }
  });

  // Re-render bounding boxes based on updated user annotations
  app.post("/api/render", async (req, res) => {
    try {
      const { sessionId, annotations } = req.body;

      if (!sessionId) {
        return res.status(400).json({ error: "Missing sessionId parameter." });
      }
      if (!annotations || !Array.isArray(annotations)) {
        return res.status(400).json({ error: "Missing or invalid annotations array." });
      }

      console.log(`Updating session ${sessionId} with ${annotations.length} objects`);

      const sessionData = await annotationService.updateSessionAnnotations(sessionId, annotations);

      return res.json({
        success: true,
        sessionId: sessionData.id,
        annotations: sessionData.annotations,
      });
    } catch (error: any) {
      console.error("Rendering API failed:", error);
      return res.status(500).json({
        error: "Re-rendering process failed.",
        details: error?.message || String(error),
      });
    }
  });

  // Serve original uploaded image
  app.get("/api/session/:id/image/original", (req, res) => {
    const sessionId = req.params.id;
    const session = annotationService.getSession(sessionId);

    if (!session) {
      return res.status(404).json({ error: "Session not found." });
    }

    res.setHeader("Content-Type", session.mimeType);
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(session.originalBuffer);
  });

  // Serve current annotated image
  app.get("/api/session/:id/image/annotated", (req, res) => {
    const sessionId = req.params.id;
    const session = annotationService.getSession(sessionId);

    if (!session) {
      return res.status(404).json({ error: "Session not found." });
    }

    // Since we output annotated image as JPEG from Jimp
    res.setHeader("Content-Type", "image/jpeg");
    // Prevent caching for annotated images so re-renders refresh properly
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    return res.send(session.annotatedBuffer);
  });

  // Export annotations in multiple formats
  app.post("/api/session/:id/export/:format", (req, res) => {
    const sessionId = req.params.id;
    const format = req.params.format; // yolo, csv, json
    const { customClasses } = req.body;

    try {
      const session = annotationService.getSession(sessionId);
      if (!session) {
        return res.status(404).json({ error: "Session not found." });
      }

      if (format === "yolo") {
        const yoloResult = annotationService.exportYolo(sessionId, customClasses);
        return res.json({
          success: true,
          format: "yolo",
          filename: `labels_${sessionId}.txt`,
          classesFilename: "classes.txt",
          content: yoloResult.annotationFileContent,
          classesContent: yoloResult.classesFileContent,
        });
      } else if (format === "csv") {
        const csvContent = annotationService.exportCsv(sessionId);
        return res.json({
          success: true,
          format: "csv",
          filename: `annotations_${sessionId}.csv`,
          content: csvContent,
        });
      } else if (format === "json") {
        const jsonContent = annotationService.exportJson(sessionId);
        return res.json({
          success: true,
          format: "json",
          filename: `annotations_${sessionId}.json`,
          content: jsonContent,
        });
      } else {
        return res.status(400).json({ error: "Unsupported export format. Use yolo, csv, or json." });
      }
    } catch (error: any) {
      console.error("Export API failed:", error);
      return res.status(500).json({
        error: "Export process failed.",
        details: error?.message || String(error),
      });
    }
  });

  // --- VITE / STATIC SERVING ---

  if (process.env.NODE_ENV !== "production") {
    // Development Mode: mount Vite middleware
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Development mode: Vite middleware loaded.");
  } else {
    // Production Mode: serve static bundle files
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
    console.log("Production mode: Serving static files from dist.");
  }

  // --- GLOBAL ERROR HANDLER ---
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error("Global Server Error Caught:", err);
    res.status(err.status || err.statusCode || 500).json({
      error: "An unexpected server error occurred.",
      details: err.message || String(err),
    });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`VisionAnnotate AI Server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
