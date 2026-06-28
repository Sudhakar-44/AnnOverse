/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type MaterialType = 'PET' | 'HDPE' | 'PVC' | 'LDPE' | 'UNKNOWN';

export interface AnnotatedObject {
  id: number;
  label: string;
  material: MaterialType;
  confidence: number;
  bbox: [number, number, number, number]; // [xmin, ymin, xmax, ymax] normalized 0-1000
  description: string;
}

export interface AnnotationSession {
  sessionId: string;
  imageWidth: number;
  imageHeight: number;
  annotations: AnnotatedObject[];
  suggestedClasses: string[];
}

export interface ActiveImageFile {
  id: string;
  file: File;
  previewUrl: string;
  status: 'idle' | 'loading' | 'success' | 'error';
  errorDetails?: string;
  session?: AnnotationSession;
}

// --- PROJECT MODE TYPES ---

export type ImageQueueStatus = 'Waiting' | 'Uploading' | 'Gemini Processing' | 'Rendering' | 'Review Ready' | 'Completed' | 'Failed';

export type ImageReviewStatus = 'Waiting' | 'Processing' | 'Needs Review' | 'Approved' | 'Completed' | 'Failed';

export interface ProjectImage {
  id: string;
  name: string;
  mimeType: string;
  status: ImageQueueStatus;
  reviewStatus: ImageReviewStatus;
  imageWidth: number;
  imageHeight: number;
  annotations: AnnotatedObject[];
  suggestedClasses: string[];
  errorDetails?: string;
  attempts: number;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  images: Record<string, ProjectImage>;
  queue: string[]; // Ordered list of image IDs in queue
  activeImageId: string | null;
}

export interface ProjectStats {
  totalImages: number;
  completedImages: number;
  failedImages: number;
  needsReviewImages: number;
  approvedImages: number;
  totalObjects: number;
  averageConfidence: number;
  reviewedImages: number;
  materialDistribution: Record<MaterialType, number>;
}

export interface ProjectFilters {
  status?: ImageReviewStatus[];
  materials?: MaterialType[];
  searchQuery?: string;
}

