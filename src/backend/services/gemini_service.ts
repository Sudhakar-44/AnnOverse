/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI, Type } from "@google/genai";
import { AnnotationEngine, GeminiAnnotationResponse } from "../schemas/annotation.js";

/**
 * Determine if an API error is transient (e.g. rate limit, overloaded server)
 * and should be retried.
 */
function isTransientError(error: any): boolean {
  if (!error) return false;
  const errMsg = String(error.message || error).toLowerCase();
  
  let errStatus = undefined;
  if (typeof error === "object") {
    errStatus = error.status || error.statusCode;
    if (error.error && typeof error.error === "object") {
      errStatus = errStatus || error.error.code;
    }
  }

  // Quota exceeded / resource exhausted shouldn't be retried immediately (requires waiting)
  // so we treat it as non-transient for immediate retry purposes, allowing instant fallback to other models.
  const isQuota = (
    errStatus === 429 || 
    errStatus === "RESOURCE_EXHAUSTED" ||
    errMsg.includes("429") ||
    errMsg.includes("quota") ||
    errMsg.includes("resource_exhausted") ||
    errMsg.includes("rate limit")
  );

  if (isQuota) {
    return false;
  }

  if (
    errStatus === 503 || 
    errStatus === "UNAVAILABLE"
  ) {
    return true;
  }
  
  // Inspect error message string
  if (
    errMsg.includes("503") ||
    errMsg.includes("unavailable") ||
    errMsg.includes("high demand") ||
    errMsg.includes("temporary") ||
    errMsg.includes("overloaded")
  ) {
    return true;
  }
  
  return false;
}

export class GeminiService implements AnnotationEngine {
  private ai: GoogleGenAI;
  private modelName: string;

  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.warn("WARNING: GEMINI_API_KEY environment variable is not defined.");
    }
    
    this.ai = new GoogleGenAI({
      apiKey: apiKey || "MOCK_KEY_FOR_BUILD_ONLY",
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
    
    this.modelName = "gemini-flash-latest";
  }

  /**
   * Annotate an image using Gemini Vision and return structured JSON
   */
  async annotateImage(imageBuffer: Buffer, mimeType: string): Promise<GeminiAnnotationResponse> {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY environment variable is required to run annotations.");
    }

    const base64Image = imageBuffer.toString("base64");
    
    const systemInstruction = `You are an advanced Computer Vision assistant. Your task is to detect and classify all recyclable material objects in the uploaded image.
You must distinguish between the Object Label (what the object is) and the Material (what the object is made of).
- Object Labels are common human-readable object names used for display (e.g. Water Bottle, Milk Bottle, PVC Pipe, Plastic Carry Bag, Cup, Container, Bucket, etc.).
- Material must be classified STRICTLY into one of the following four training classes:
  1. PET
  2. HDPE
  3. PVC
  4. LDPE
If the material is uncertain or not clearly one of these four classes, return UNKNOWN. Never guess or hallucinate.
Do not use other names as materials. Only PET, HDPE, PVC, LDPE, or UNKNOWN are allowed.

Example classification pairings:
- Object Label: 'Water Bottle' -> Material: 'PET'
- Object Label: 'Milk Bottle' -> Material: 'HDPE'
- Object Label: 'PVC Pipe' -> Material: 'PVC'
- Object Label: 'Plastic Carry Bag' -> Material: 'LDPE'
- Object Label: 'Aluminum Can' -> Material: 'UNKNOWN'

Never return a material label like 'Bottle', 'Cup', 'Container', 'Can' etc. as the material value. Material values MUST be exactly one of: PET, HDPE, PVC, LDPE, UNKNOWN.

For each object, you must:
1. Provide a unique sequential ID starting at 1.
2. Identify its common object name/label.
3. Classify its material to PET, HDPE, PVC, LDPE, or UNKNOWN.
4. Estimate the object confidence (0.0 to 1.0).
5. Provide a bounding box [xmin, ymin, xmax, ymax] normalized on a scale of 0 to 1000.
6. Provide a short, precise description of the object.
7. Provide suggested classes representing the distinct materials detected.`;

    const imagePart = {
      inlineData: {
        mimeType: mimeType,
        data: base64Image,
      },
    };

    const textPart = {
      text: "Analyze this image and identify all visible recyclable material objects. Return only structured JSON matching the requested schema.",
    };

    // List of models to try in case of heavy load or transient availability issues
    const modelsToTry = Array.from(new Set([
      "gemini-3.1-flash-lite",
      "gemini-2.5-flash",
      "gemini-flash-latest",
      "gemini-3.5-flash"
    ]));
    let lastError: any = null;

    for (const model of modelsToTry) {
      const maxAttempts = 2;
      let attempt = 0;
      
      while (attempt < maxAttempts) {
        attempt++;
        try {
          console.log(`[GeminiService] Attempting annotation with model: ${model} (Attempt ${attempt}/${maxAttempts})`);
          
          const response = await this.ai.models.generateContent({
            model: model,
            contents: [imagePart, textPart],
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  image_width: { 
                    type: Type.INTEGER,
                    description: "Estimate or extract the image width in pixels."
                  },
                  image_height: { 
                    type: Type.INTEGER,
                    description: "Estimate or extract the image height in pixels."
                  },
                  objects: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.INTEGER },
                        label: { type: Type.STRING },
                        material: { 
                          type: Type.STRING,
                          description: "Allowed values: PET, HDPE, PVC, LDPE, UNKNOWN"
                        },
                        confidence: { type: Type.NUMBER },
                        bbox: {
                          type: Type.ARRAY,
                          items: { type: Type.INTEGER },
                          description: "List of 4 integers: [xmin, ymin, xmax, ymax], normalized from 0 to 1000 relative to image size."
                        },
                        description: { type: Type.STRING }
                      },
                      required: ["id", "label", "material", "confidence", "bbox", "description"]
                    }
                  },
                  suggested_classes: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  }
                },
                required: ["image_width", "image_height", "objects", "suggested_classes"]
              }
            }
          });

          const responseText = response.text;
          if (!responseText) {
            throw new Error("Empty response returned from Gemini.");
          }

          const parsed: GeminiAnnotationResponse = JSON.parse(responseText);
          
          // Clean and validate properties in case Gemini returns slightly invalid fields
          if (!parsed.objects || !Array.isArray(parsed.objects)) {
            parsed.objects = [];
          }
          
          parsed.objects = parsed.objects.map((obj, index) => {
            // Ensure standard fields are robust
            let bbox = obj.bbox;
            if (!bbox || bbox.length !== 4) {
              bbox = [100, 100, 900, 900]; // fallback
            }
            
            // Clean material to match allowed enum
            const materialRaw = String(obj.material || 'UNKNOWN').toUpperCase().trim();
            const allowedMaterials = ['PET', 'HDPE', 'PVC', 'LDPE', 'UNKNOWN'];
            const material = allowedMaterials.includes(materialRaw) ? materialRaw : 'UNKNOWN';

            return {
              id: obj.id || (index + 1),
              label: obj.label || "Object",
              material: material as any,
              confidence: typeof obj.confidence === 'number' ? obj.confidence : 0.8,
              bbox: [
                Math.max(0, Math.min(1000, Number(bbox[0]) || 0)),
                Math.max(0, Math.min(1000, Number(bbox[1]) || 0)),
                Math.max(0, Math.min(1000, Number(bbox[2]) || 0)),
                Math.max(0, Math.min(1000, Number(bbox[3]) || 0))
              ] as [number, number, number, number],
              description: obj.description || ""
            };
          });

          if (!parsed.suggested_classes || !Array.isArray(parsed.suggested_classes)) {
            parsed.suggested_classes = [];
          }

          console.log(`[GeminiService] Successfully annotated image using model: ${model}`);
          return parsed;

        } catch (error: any) {
          lastError = error;
          console.warn(`[GeminiService] Error with model ${model} (Attempt ${attempt}/${maxAttempts}):`, error);
          
          const isTransient = isTransientError(error);
          if (isTransient && attempt < maxAttempts) {
            // Exponential backoff with jitter
            const baseDelay = 1500;
            const delay = Math.pow(2, attempt - 1) * baseDelay + (Math.random() * 400 - 200);
            console.log(`[GeminiService] Transient overload or service error detected. Retrying in ${Math.round(delay)}ms...`);
            await new Promise((resolve) => setTimeout(resolve, delay));
          } else {
            console.warn(`[GeminiService] Moving on from current attempt/model due to limits or final attempt.`);
            break;
          }
        }
      }
    }

    console.error("Gemini API error during annotation after trying all candidate models and retries:", lastError);
    throw lastError;
  }
}
