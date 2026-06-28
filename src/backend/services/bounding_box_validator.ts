/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AnnotatedObject } from "../schemas/annotation.js";

export class BoundingBoxValidator {
  /**
   * Validates, swaps, clamps, and filters annotated objects based on bounding box constraints.
   * Returns a clean list of valid annotated objects.
   * Coordinates are expected on a normalized [0, 1000] scale.
   */
  static validate(objects: AnnotatedObject[]): AnnotatedObject[] {
    if (!objects || !Array.isArray(objects)) return [];

    return objects
      .map((obj) => {
        if (!obj || !Array.isArray(obj.bbox) || obj.bbox.length !== 4) {
          return null;
        }

        let [xmin, ymin, xmax, ymax] = obj.bbox;

        // 1. Reject if any coordinate is NaN or Infinity
        if (
          !Number.isFinite(xmin) ||
          !Number.isFinite(ymin) ||
          !Number.isFinite(xmax) ||
          !Number.isFinite(ymax)
        ) {
          return null;
        }

        // 2. Reject negative coordinates
        if (xmin < 0 || ymin < 0 || xmax < 0 || ymax < 0) {
          return null;
        }

        // 3. Swap coordinates when needed (if min > max)
        if (xmin > xmax) {
          const temp = xmin;
          xmin = xmax;
          xmax = temp;
        }
        if (ymin > ymax) {
          const temp = ymin;
          ymin = ymax;
          ymax = temp;
        }

        // 4. Clamp coordinates to ensure bounding boxes never leave the [0, 1000] image canvas
        xmin = Math.max(0, Math.min(1000, xmin));
        ymin = Math.max(0, Math.min(1000, ymin));
        xmax = Math.max(0, Math.min(1000, xmax));
        ymax = Math.max(0, Math.min(1000, ymax));

        // 5. Reject if width <= 0 or height <= 0
        const width = xmax - xmin;
        const height = ymax - ymin;
        if (width <= 0 || height <= 0) {
          return null;
        }

        return {
          ...obj,
          bbox: [
            Math.round(xmin),
            Math.round(ymin),
            Math.round(xmax),
            Math.round(ymax)
          ] as [number, number, number, number]
        };
      })
      .filter((obj): obj is AnnotatedObject => obj !== null);
  }
}
