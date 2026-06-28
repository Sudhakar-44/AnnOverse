/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GeminiService } from "./gemini_service.js";
import { Renderer } from "./renderer.js";
import { AnnotatedObject, GeminiAnnotationResponse } from "../schemas/annotation.js";
import { YoloExporter, YoloExportResult } from "../exporters/yolo_exporter.js";

export interface SessionData {
  id: string;
  originalBuffer: Buffer;
  annotatedBuffer: Buffer;
  mimeType: string;
  imageWidth: number;
  imageHeight: number;
  annotations: AnnotatedObject[];
  suggestedClasses: string[];
}

export class AnnotationService {
  private geminiService: GeminiService;
  private renderer: Renderer;
  // In-memory storage for active sessions
  private sessions: Map<string, SessionData>;

  constructor() {
    this.geminiService = new GeminiService();
    this.renderer = new Renderer();
    this.sessions = new Map<string, SessionData>();
  }

  /**
   * Start a new annotation session by uploading an image and calling Gemini
   */
  async createSession(
    sessionId: string,
    imageBuffer: Buffer,
    mimeType: string
  ): Promise<SessionData> {
    // 1. Send image to Gemini Vision API for structured JSON output
    const result: GeminiAnnotationResponse = await this.geminiService.annotateImage(
      imageBuffer,
      mimeType
    );

    // 2. Render initial annotations on the image
    const annotatedBuffer = await this.renderer.renderAnnotations(
      imageBuffer,
      result.objects
    );

    const sessionData: SessionData = {
      id: sessionId,
      originalBuffer: imageBuffer,
      annotatedBuffer: annotatedBuffer,
      mimeType: mimeType,
      imageWidth: result.image_width,
      imageHeight: result.image_height,
      annotations: result.objects,
      suggestedClasses: result.suggested_classes,
    };

    // 3. Store the session in memory
    this.sessions.set(sessionId, sessionData);

    return sessionData;
  }

  /**
   * Retrieve an active session
   */
  getSession(sessionId: string): SessionData | undefined {
    return this.sessions.get(sessionId);
  }

  /**
   * Update annotations and re-render the image
   */
  async updateSessionAnnotations(
    sessionId: string,
    updatedAnnotations: AnnotatedObject[]
  ): Promise<SessionData> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session with ID ${sessionId} not found.`);
    }

    // Render new bounding boxes on top of original image
    const updatedAnnotatedBuffer = await this.renderer.renderAnnotations(
      session.originalBuffer,
      updatedAnnotations
    );

    // Update session store
    session.annotations = updatedAnnotations;
    session.annotatedBuffer = updatedAnnotatedBuffer;
    this.sessions.set(sessionId, session);

    return session;
  }

  /**
   * Export YOLO bounding boxes
   */
  exportYolo(sessionId: string, customClasses?: string[]): YoloExportResult {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session with ID ${sessionId} not found.`);
    }
    return YoloExporter.export(session.annotations);
  }

  /**
   * Export CSV format representation
   */
  exportCsv(sessionId: string): string {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session with ID ${sessionId} not found.`);
    }

    const headers = ["ID", "Label", "Material", "Confidence", "XMin", "YMin", "XMax", "YMax", "Description"];
    const rows = session.annotations.map(obj => [
      obj.id,
      `"${obj.label.replace(/"/g, '""')}"`,
      obj.material,
      obj.confidence.toFixed(4),
      obj.bbox[0],
      obj.bbox[1],
      obj.bbox[2],
      obj.bbox[3],
      `"${obj.description.replace(/"/g, '""')}"`
    ]);

    return [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
  }

  /**
   * Export JSON metadata format
   */
  exportJson(sessionId: string): string {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session with ID ${sessionId} not found.`);
    }

    const exportData = {
      image_width: session.imageWidth,
      image_height: session.imageHeight,
      objects: session.annotations,
      suggested_classes: session.suggestedClasses,
    };

    return JSON.stringify(exportData, null, 2);
  }
}
