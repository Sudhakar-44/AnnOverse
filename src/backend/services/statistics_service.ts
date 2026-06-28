/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ProjectService } from "./project_service.js";
import { ProjectStats, MaterialType } from "../../types.js";

export class StatisticsService {
  constructor(private projectService: ProjectService) {}

  /**
   * Calculate live statistics for a project based on current state of all images
   */
  getProjectStats(projectId: string): ProjectStats {
    const project = this.projectService.getProject(projectId);
    if (!project) {
      throw new Error(`Project with ID ${projectId} not found.`);
    }

    const images = Object.values(project.images);
    const totalImages = images.length;

    let completedImages = 0;
    let failedImages = 0;
    let needsReviewImages = 0;
    let approvedImages = 0;
    let reviewedImages = 0;

    let totalObjects = 0;
    let totalConfidenceSum = 0;
    let objectsWithConfidence = 0;

    // Initialize material distribution counts
    const materialDistribution: Record<MaterialType, number> = {
      PET: 0,
      HDPE: 0,
      PVC: 0,
      LDPE: 0,
      UNKNOWN: 0,
    };

    images.forEach((img) => {
      // Image status counts
      if (img.status === "Failed") {
        failedImages++;
      }
      
      // Review status counts
      if (img.reviewStatus === "Approved") {
        approvedImages++;
        reviewedImages++;
      } else if (img.reviewStatus === "Failed") {
        reviewedImages++;
      } else if (img.reviewStatus === "Needs Review") {
        needsReviewImages++;
      } else if (img.reviewStatus === "Completed") {
        completedImages++;
        reviewedImages++;
      }

      // Aggregate object-level metadata
      if (img.annotations && Array.isArray(img.annotations)) {
        totalObjects += img.annotations.length;
        
        img.annotations.forEach((obj) => {
          // Track material type distribution
          const mat = (obj.material || "UNKNOWN").toUpperCase() as MaterialType;
          if (mat in materialDistribution) {
            materialDistribution[mat]++;
          } else {
            materialDistribution["UNKNOWN"]++;
          }

          // Accumulate confidence score for average
          if (typeof obj.confidence === "number") {
            totalConfidenceSum += obj.confidence;
            objectsWithConfidence++;
          }
        });
      }
    });

    const averageConfidence = objectsWithConfidence > 0 
      ? Number((totalConfidenceSum / objectsWithConfidence).toFixed(4)) 
      : 1.0;

    return {
      totalImages,
      completedImages,
      failedImages,
      needsReviewImages,
      approvedImages,
      reviewedImages,
      totalObjects,
      averageConfidence,
      materialDistribution,
    };
  }
}
