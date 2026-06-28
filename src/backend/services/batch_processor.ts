/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ProjectService } from "./project_service.js";
import { QueueService } from "./queue_service.js";
import { AnnotationEngine } from "../schemas/annotation.js";
import { Renderer } from "./renderer.js";
import { ProjectImage, ImageQueueStatus, ImageReviewStatus } from "../../types.js";

export class BatchProcessor {
  private activeWorkers = 0;
  private readonly maxWorkers = 3;
  private isRunning = false;

  constructor(
    private projectService: ProjectService,
    private queueService: QueueService,
    private annotationEngine: AnnotationEngine,
    private renderer: Renderer
  ) {}

  /**
   * Start processing the project image waitlist in the background
   */
  start(projectId: string): void {
    if (this.isRunning) {
      // Already running, let's keep running and trigger a scan
      this.scanAndRun(projectId);
      return;
    }

    this.isRunning = true;
    console.log(`[BatchProcessor] Starting batch queue processor for project: ${projectId}`);
    this.scanAndRun(projectId);
  }

  /**
   * Process loop that spawns workers up to the concurrency limit (default = 3)
   */
  private scanAndRun(projectId: string): void {
    if (!this.isRunning) return;

    while (this.activeWorkers < this.maxWorkers) {
      const imageId = this.queueService.claimNextImage();
      if (!imageId) {
        break; // No more waiting items in queue
      }

      this.activeWorkers++;
      
      // Update image status to reflect active AI analysis
      this.projectService.updateImageState(projectId, imageId, {
        status: "Gemini Processing",
        reviewStatus: "Processing"
      });

      // Run task in background
      this.processImageWithRetries(projectId, imageId)
        .catch((err) => {
          console.error(`[BatchProcessor] Fatal processing failure for image ${imageId}:`, err);
        })
        .finally(() => {
          this.activeWorkers--;
          // Recurse to handle next items in queue
          this.scanAndRun(projectId);
        });
    }

    if (this.activeWorkers === 0 && this.queueService.isIdle()) {
      this.isRunning = false;
      console.log(`[BatchProcessor] Batch processing completed for project: ${projectId}`);
    }
  }

  /**
   * Run Gemini annotation and Jimp rendering with up to 3 retries
   */
  private async processImageWithRetries(projectId: string, imageId: string): Promise<void> {
    const maxRetries = 3;
    let attempt = 0;
    let lastError: any = null;

    const originalBuffer = this.projectService.getImageBuffer(imageId, "original");
    const imageMeta = this.projectService.getProject(projectId)?.images[imageId];

    if (!originalBuffer || !imageMeta) {
      console.error(`[BatchProcessor] Missing assets or metadata for image ${imageId}`);
      this.queueService.updateStatus(imageId, "Failed");
      this.projectService.updateImageState(projectId, imageId, {
        status: "Failed",
        reviewStatus: "Failed",
        errorDetails: "Image buffer or metadata not found."
      });
      return;
    }

    while (attempt < maxRetries) {
      attempt++;
      try {
        console.log(`[BatchProcessor] Image ${imageMeta.name} (ID: ${imageId}) - AI Attempt ${attempt}/${maxRetries}`);
        
        // 1. Call Annotation Engine (Dependency Injected, e.g. Gemini API)
        const response = await this.annotationEngine.annotateImage(
          originalBuffer,
          imageMeta.mimeType
        );

        // 2. Render initial bounding boxes on image
        console.log(`[BatchProcessor] Rendering bounding boxes for ${imageMeta.name}`);
        this.queueService.updateStatus(imageId, "Rendering");
        this.projectService.updateImageState(projectId, imageId, {
          status: "Rendering"
        });

        const annotatedBuffer = await this.renderer.renderAnnotations(
          originalBuffer,
          response.objects
        );

        // Save annotated buffer
        this.projectService.updateImageAnnotatedBuffer(imageId, annotatedBuffer);

        // Determine if any annotation has low confidence (< 0.60)
        const hasLowConfidence = response.objects.some(obj => obj.confidence < 0.60);
        const reviewStatus: ImageReviewStatus = hasLowConfidence ? "Needs Review" : "Completed";

        // 3. Complete processing and make image Review Ready
        this.queueService.updateStatus(imageId, "Review Ready");
        this.projectService.updateImageState(projectId, imageId, {
          status: "Review Ready",
          reviewStatus: reviewStatus,
          imageWidth: response.image_width,
          imageHeight: response.image_height,
          annotations: response.objects,
          suggestedClasses: response.suggested_classes,
          attempts: attempt,
          errorDetails: undefined
        });

        console.log(`[BatchProcessor] Success! Image ${imageMeta.name} is now Ready for Review (${reviewStatus}).`);
        return; // Success, exit retry loop
      } catch (error: any) {
        lastError = error;
        console.warn(`[BatchProcessor] Attempt ${attempt} failed for ${imageMeta.name}:`, error?.message || error);
        
        // Brief delay before retrying
        if (attempt < maxRetries) {
          const delay = 1000 * attempt;
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }

    // If we reach here, all 3 retries failed
    console.error(`[BatchProcessor] Image ${imageMeta.name} failed all ${maxRetries} processing attempts.`);
    this.queueService.updateStatus(imageId, "Failed");
    this.projectService.updateImageState(projectId, imageId, {
      status: "Failed",
      reviewStatus: "Failed",
      attempts: maxRetries,
      errorDetails: lastError?.message || String(lastError) || "All retry attempts failed."
    });
  }
}
