/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AnnotatedObject } from "../schemas/annotation.js";
import { BoundingBoxValidator } from "../services/bounding_box_validator.js";

export interface YoloExportResult {
  annotationFileContent: string; // The YOLO format label content
  classesFileContent: string;    // The list of classes (classes.txt)
  classesMap: Record<string, number>;
}

export class YoloExporter {
  /**
   * Convert annotations to YOLO format.
   * Format: <class_id> <x_center> <y_center> <width> <height>
   * All coordinates are normalized from 0.0 to 1.0.
   */
  static export(objects: AnnotatedObject[]): YoloExportResult {
    // Validate the bounding boxes first using the reusable validator
    const validObjects = BoundingBoxValidator.validate(objects);

    const classesList = ["PET", "HDPE", "PVC", "LDPE"];
    const classesMap: Record<string, number> = {
      PET: 0,
      HDPE: 1,
      PVC: 2,
      LDPE: 3
    };

    const lines: string[] = [];

    validObjects.forEach(obj => {
      const material = String(obj.material || "").toUpperCase().trim();
      const classId = classesMap[material];

      // If material is UNKNOWN, OTHER, or undefined, do not export (skip it)
      if (classId === undefined) {
        return;
      }

      // Bbox coordinates are 0-1000 scale relative to width/height
      // Let's normalize them to 0.0 - 1.0 scale
      const xmin = obj.bbox[0] / 1000;
      const ymin = obj.bbox[1] / 1000;
      const xmax = obj.bbox[2] / 1000;
      const ymax = obj.bbox[3] / 1000;

      // Calculate width & height (normalized 0.0 to 1.0)
      const width = Math.max(0, xmax - xmin);
      const height = Math.max(0, ymax - ymin);

      // Calculate center coordinates (normalized 0.0 to 1.0)
      const x_center = xmin + width / 2;
      const y_center = ymin + height / 2;

      // YOLO lines: class_id x_center y_center width height (formatted to 6 decimal places)
      lines.push(
        `${classId} ${x_center.toFixed(6)} ${y_center.toFixed(6)} ${width.toFixed(6)} ${height.toFixed(6)}`
      );
    });

    return {
      annotationFileContent: lines.join("\n"),
      classesFileContent: classesList.join("\n"),
      classesMap
    };
  }
}

