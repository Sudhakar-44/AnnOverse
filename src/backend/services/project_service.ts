/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Project, ProjectImage, ImageQueueStatus, ImageReviewStatus } from "../../types.js";
import crypto from "crypto";

export class ProjectService {
  private projects: Map<string, Project> = new Map();
  
  // In-memory store for binary buffers (separate from JSON states to optimize speed and memory footprint)
  private imageBuffers: Map<string, { original: Buffer; annotated: Buffer | null }> = new Map();

  constructor() {}

  /**
   * Create a new dataset annotation project
   */
  createProject(name: string): Project {
    const projectId = crypto.randomUUID();
    const newProject: Project = {
      id: projectId,
      name: name || "Untitled Dataset Project",
      createdAt: new Date().toISOString(),
      images: {},
      queue: [],
      activeImageId: null,
    };
    this.projects.set(projectId, newProject);
    return newProject;
  }

  /**
   * Retrieve a project by ID
   */
  getProject(projectId: string): Project | undefined {
    return this.projects.get(projectId);
  }

  /**
   * Get all projects
   */
  listProjects(): Project[] {
    return Array.from(this.projects.values());
  }

  /**
   * Add a new image file to a project's queue
   */
  addImageToProject(
    projectId: string,
    fileName: string,
    buffer: Buffer,
    mimeType: string
  ): ProjectImage {
    const project = this.projects.get(projectId);
    if (!project) {
      throw new Error(`Project with ID ${projectId} not found.`);
    }

    const imageId = crypto.randomUUID();
    const newImage: ProjectImage = {
      id: imageId,
      name: fileName,
      mimeType: mimeType,
      status: "Waiting",
      reviewStatus: "Waiting",
      imageWidth: 0,
      imageHeight: 0,
      annotations: [],
      suggestedClasses: [],
      attempts: 0,
    };

    // Save image state in project
    project.images[imageId] = newImage;
    project.queue.push(imageId);

    // If no active image, make this the first active image
    if (!project.activeImageId) {
      project.activeImageId = imageId;
    }

    // Save binary buffers
    this.imageBuffers.set(imageId, {
      original: buffer,
      annotated: null,
    });

    this.projects.set(projectId, project);
    return newImage;
  }

  /**
   * Retrieve image binary buffers
   */
  getImageBuffer(imageId: string, type: "original" | "annotated"): Buffer | null {
    const record = this.imageBuffers.get(imageId);
    if (!record) return null;
    return type === "original" ? record.original : record.annotated;
  }

  /**
   * Save the newly rendered or updated annotation image buffer
   */
  updateImageAnnotatedBuffer(imageId: string, annotatedBuffer: Buffer): void {
    const record = this.imageBuffers.get(imageId);
    if (record) {
      record.annotated = annotatedBuffer;
      this.imageBuffers.set(imageId, record);
    }
  }

  /**
   * Update the JSON meta status of a project image
   */
  updateImageState(
    projectId: string,
    imageId: string,
    updates: Partial<ProjectImage>
  ): ProjectImage {
    const project = this.projects.get(projectId);
    if (!project) {
      throw new Error(`Project ${projectId} not found.`);
    }

    const img = project.images[imageId];
    if (!img) {
      throw new Error(`Image ${imageId} not found in project ${projectId}.`);
    }

    const updatedImage = {
      ...img,
      ...updates,
    };

    project.images[imageId] = updatedImage;
    this.projects.set(projectId, project);
    return updatedImage;
  }

  /**
   * Update the active selected image ID
   */
  setActiveImage(projectId: string, imageId: string | null): void {
    const project = this.projects.get(projectId);
    if (project) {
      project.activeImageId = imageId;
      this.projects.set(projectId, project);
    }
  }

  /**
   * Delete a project and its assets from memory
   */
  deleteProject(projectId: string): void {
    const project = this.projects.get(projectId);
    if (project) {
      // Free buffer memory
      Object.keys(project.images).forEach((imgId) => {
        this.imageBuffers.delete(imgId);
      });
      this.projects.delete(projectId);
    }
  }
}
