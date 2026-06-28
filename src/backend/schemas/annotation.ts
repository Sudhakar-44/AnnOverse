/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type MaterialType = 'PET' | 'HDPE' | 'PVC' | 'LDPE' | 'UNKNOWN';

export interface BoundingBox {
  // [xmin, ymin, xmax, ymax] normalized 0-1000
  bbox: [number, number, number, number];
}

export interface AnnotatedObject {
  id: number;
  label: string;
  material: MaterialType;
  confidence: number;
  bbox: [number, number, number, number]; // [xmin, ymin, xmax, ymax] normalized 0-1000
  description: string;
}

export interface GeminiAnnotationResponse {
  image_width: number;
  image_height: number;
  objects: AnnotatedObject[];
  suggested_classes: string[];
}

export interface AnnotationEngine {
  annotateImage(imageBuffer: Buffer, mimeType: string): Promise<GeminiAnnotationResponse>;
}
