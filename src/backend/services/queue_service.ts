/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ImageQueueStatus } from "../../types.js";

export class QueueService {
  // Map of imageId -> ImageQueueStatus
  private statuses: Map<string, ImageQueueStatus> = new Map();
  // Ordered array of imageIds currently waiting for processing
  private waitlist: string[] = [];
  // Set of imageIds currently being processed by AI workers
  private activeJobs: Set<string> = new Set();

  constructor() {}

  /**
   * Register a new image in the queue
   */
  registerImage(imageId: string, initialStatus: ImageQueueStatus = "Waiting"): void {
    this.statuses.set(imageId, initialStatus);
    if (initialStatus === "Waiting") {
      this.waitlist.push(imageId);
    }
  }

  /**
   * Grab the next waiting image ID from the queue
   */
  claimNextImage(): string | null {
    if (this.waitlist.length === 0) {
      return null;
    }
    const imageId = this.waitlist.shift()!;
    this.activeJobs.add(imageId);
    this.statuses.set(imageId, "Gemini Processing");
    return imageId;
  }

  /**
   * Update the status of an image in the queue
   */
  updateStatus(imageId: string, status: ImageQueueStatus): void {
    this.statuses.set(imageId, status);
    
    if (status !== "Waiting" && status !== "Gemini Processing") {
      // If it has finished or failed, make sure it is not in active or waiting lists
      this.activeJobs.delete(imageId);
      this.waitlist = this.waitlist.filter((id) => id !== imageId);
    }
  }

  /**
   * Get the current status of an image
   */
  getStatus(imageId: string): ImageQueueStatus | undefined {
    return this.statuses.get(imageId);
  }

  /**
   * Check if queue is completely finished
   */
  isIdle(): boolean {
    return this.waitlist.length === 0 && this.activeJobs.size === 0;
  }

  /**
   * Reset or clear queue for cleanup
   */
  clear(): void {
    this.statuses.clear();
    this.waitlist = [];
    this.activeJobs.clear();
  }
}
