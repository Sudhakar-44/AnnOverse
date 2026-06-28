/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ProjectService } from "./project_service.js";
import { Renderer } from "./renderer.js";
import { ProjectImage, AnnotatedObject, ImageReviewStatus } from "../../types.js";

export class ReviewService {
  constructor(
    private projectService: ProjectService,
    private renderer: Renderer
  ) {}

  /**
   * Save user edits to bounding boxes, labels, materials, or details.
   * Auto-renders updated boxes immediately to keep visual previews in sync.
   */
  async updateAnnotations(
    projectId: string,
    imageId: string,
    annotations: AnnotatedObject[]
  ): Promise<ProjectImage> {
    const project = this.projectService.getProject(projectId);
    if (!project) {
      throw new Error(`Project with ID ${projectId} not found.`);
    }

    const image = project.images[imageId];
    if (!image) {
      throw new Error(`Image with ID ${imageId} not found in project.`);
    }

    const originalBuffer = this.projectService.getImageBuffer(imageId, "original");
    if (!originalBuffer) {
      throw new Error(`Original image buffer for ${imageId} not found.`);
    }

    // Render new bounding boxes on top of original image
    console.log(`[ReviewService] Re-rendering updated bounding boxes for image: ${image.name}`);
    const annotatedBuffer = await this.renderer.renderAnnotations(
      originalBuffer,
      annotations
    );

    // Save newly rendered image buffer
    this.projectService.updateImageAnnotatedBuffer(imageId, annotatedBuffer);

    // Check if confidence is restored or if we should retain the state
    const hasLowConfidence = annotations.some((obj) => obj.confidence < 0.60);
    let newReviewStatus: ImageReviewStatus = image.reviewStatus;
    
    // If the image is currently Waiting or Processing, move it to Completed or Needs Review
    if (image.reviewStatus === "Waiting" || image.reviewStatus === "Processing") {
      newReviewStatus = hasLowConfidence ? "Needs Review" : "Completed";
    }

    // Auto save annotations and status
    const updatedImage = this.projectService.updateImageState(projectId, imageId, {
      annotations: annotations,
      status: "Review Ready",
      reviewStatus: newReviewStatus,
    });

    return updatedImage;
  }

  /**
   * Mark an image as human approved
   */
  async approveImage(projectId: string, imageId: string): Promise<ProjectImage> {
    console.log(`[ReviewService] Approving image: ${imageId} in project: ${projectId}`);
    return this.projectService.updateImageState(projectId, imageId, {
      reviewStatus: "Approved",
      reviewedBy: "Human Reviewer",
      reviewedAt: new Date().toISOString(),
    });
  }

  /**
   * Mark an image as human rejected
   */
  async rejectImage(projectId: string, imageId: string): Promise<ProjectImage> {
    console.log(`[ReviewService] Rejecting image: ${imageId} in project: ${projectId}`);
    return this.projectService.updateImageState(projectId, imageId, {
      reviewStatus: "Failed", // map to 'Failed' review status as rejected
      reviewedBy: "Human Reviewer",
      reviewedAt: new Date().toISOString(),
    });
  }

  /**
   * Skip an image, marking review completed without changes
   */
  async skipImage(projectId: string, imageId: string): Promise<ProjectImage> {
    console.log(`[ReviewService] Skipping image: ${imageId} in project: ${projectId}`);
    const project = this.projectService.getProject(projectId);
    const image = project?.images[imageId];
    const currentReview = image?.reviewStatus === "Needs Review" ? "Completed" : (image?.reviewStatus ?? "Completed");
    return this.projectService.updateImageState(projectId, imageId, {
      reviewStatus: currentReview as ImageReviewStatus,
      reviewedBy: "Human Reviewer",
      reviewedAt: new Date().toISOString(),
    });
  }
}
