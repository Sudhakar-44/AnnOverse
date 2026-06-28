/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import AdmZip from "adm-zip";
import { ProjectService } from "./project_service.js";
import { StatisticsService } from "./statistics_service.js";
import { YoloExporter } from "../exporters/yolo_exporter.js";

export class ExportService {
  constructor(
    private projectService: ProjectService,
    private statisticsService: StatisticsService
  ) {}

  /**
   * Export the entire project dataset as a self-contained ZIP archive.
   * Conforms to standard ML pipelines (images/, labels/, metadata/, csv, summary stats).
   */
  exportProjectZip(projectId: string, customClasses?: string[]): Buffer {
    const project = this.projectService.getProject(projectId);
    if (!project) {
      throw new Error(`Project with ID ${projectId} not found.`);
    }

    const zip = new AdmZip();
    const images = Object.values(project.images);

    // List of classes across all annotations for classes.txt - restricted strictly to material classes
    const classesList = ["PET", "HDPE", "PVC", "LDPE"];

    // Write global metadata summary lists
    const csvHeaders = ["ID", "ImageName", "Label", "Material", "Confidence", "XMin", "YMin", "XMax", "YMax", "ReviewStatus", "Reviewer"];
    const csvRows: string[] = [csvHeaders.join(",")];

    // Keep track of active images/annotations loop
    images.forEach((img) => {
      const safeName = img.name.replace(/[^a-zA-Z0-9.-]/g, "_");
      const baseName = safeName.substring(0, safeName.lastIndexOf(".")) || safeName;
      const ext = safeName.substring(safeName.lastIndexOf(".")) || ".jpg";

      // 1. Add original input image
      const originalBuffer = this.projectService.getImageBuffer(img.id, "original");
      if (originalBuffer) {
        zip.addFile(`images/${safeName}`, originalBuffer);
      }

      // 2. Add annotated overlay image (if success and exists)
      const annotatedBuffer = this.projectService.getImageBuffer(img.id, "annotated");
      if (annotatedBuffer) {
        zip.addFile(`annotated/${baseName}_annotated.jpg`, annotatedBuffer);
      }

      // 3. Generate YOLO label file (TXT) and add it
      if (img.annotations && img.annotations.length > 0) {
        const yoloResult = YoloExporter.export(img.annotations);
        zip.addFile(`labels/${baseName}.txt`, Buffer.from(yoloResult.annotationFileContent, "utf-8"));
      }

      // 4. Create image metadata record (JSON) and add it
      const metadataContent = {
        imageId: img.id,
        imageName: img.name,
        imageWidth: img.imageWidth,
        imageHeight: img.imageHeight,
        status: img.status,
        reviewStatus: img.reviewStatus,
        reviewer: img.reviewedBy || null,
        timestamp: img.reviewedAt || null,
        annotations: img.annotations,
        suggestedClasses: img.suggestedClasses,
      };
      zip.addFile(`metadata/${baseName}_meta.json`, Buffer.from(JSON.stringify(metadataContent, null, 2), "utf-8"));

      // 5. Append rows to the global CSV file
      if (img.annotations) {
        img.annotations.forEach((obj) => {
          const row = [
            obj.id,
            `"${img.name.replace(/"/g, '""')}"`,
            `"${obj.label.replace(/"/g, '""')}"`,
            obj.material,
            obj.confidence.toFixed(4),
            obj.bbox[0],
            obj.bbox[1],
            obj.bbox[2],
            obj.bbox[3],
            img.reviewStatus,
            `"${(img.reviewedBy || "None").replace(/"/g, '""')}"`,
          ];
          csvRows.push(row.join(","));
        });
      }
    });

    // 6. Add classes.txt for YOLO configuration mapping
    zip.addFile("labels/classes.txt", Buffer.from(classesList.join("\n"), "utf-8"));

    // 7. Add global summary.csv
    zip.addFile("summary.csv", Buffer.from(csvRows.join("\n"), "utf-8"));

    // 8. Add global statistics.json file
    const stats = this.statisticsService.getProjectStats(projectId);
    zip.addFile("statistics.json", Buffer.from(JSON.stringify(stats, null, 2), "utf-8"));

    // Generate in-memory ZIP buffer
    return zip.toBuffer();
  }
}
