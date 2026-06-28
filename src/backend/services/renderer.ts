/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import Jimp from "jimp";
import sharp from "sharp";
import { AnnotatedObject, MaterialType } from "../schemas/annotation.js";
import { BoundingBoxValidator } from "./bounding_box_validator.js";

/**
 * Ensures that an image buffer is in a format supported natively by Jimp (JPEG, PNG, GIF).
 * If it's a format like WebP, converts it using sharp to PNG first.
 */
async function ensureJimpCompatibleBuffer(buffer: Buffer): Promise<Buffer> {
  if (buffer.length < 4) return buffer;
  
  // Check for JPEG magic bytes (FF D8 FF)
  const isJpeg = buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
  // Check for PNG magic bytes (89 50 4E 47)
  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
  // Check for GIF magic bytes (GIF8 / 47 49 46 38)
  const isGif = buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38;
  
  if (isJpeg || isPng || isGif) {
    return buffer;
  }
  
  try {
    console.log("[Renderer] Image format potentially unsupported by Jimp (e.g. WebP). Converting to PNG via sharp.");
    return await sharp(buffer).png().toBuffer();
  } catch (err) {
    console.warn("[Renderer] Failed to convert image via sharp, falling back to original:", err);
    return buffer;
  }
}

// Map materials to standard colors (RGBA hex numbers)
const MATERIAL_COLORS: Record<MaterialType, number> = {
  PET: 0x3B82F6FF,      // Bright Blue
  HDPE: 0x10B981FF,     // Emerald Green
  PVC: 0xEF4444FF,      // Red
  LDPE: 0xF59E0BFF,     // Orange/Amber
  UNKNOWN: 0x9CA3AFFF,  // Light Gray
};

export class Renderer {
  /**
   * Draw an outline rectangle of a specified thickness
   */
  private drawRect(
    image: any,
    x: number,
    y: number,
    w: number,
    h: number,
    thickness: number,
    colorHex: number
  ) {
    const imgWidth = image.bitmap.width;
    const imgHeight = image.bitmap.height;

    for (let t = 0; t < thickness; t++) {
      // Top and Bottom horizontal lines
      for (let i = 0; i < w; i++) {
        const px = x + i;
        if (px >= 0 && px < imgWidth) {
          const pyTop = y + t;
          if (pyTop >= 0 && pyTop < imgHeight) {
            image.setPixelColor(colorHex, px, pyTop);
          }
          const pyBot = y + h - 1 - t;
          if (pyBot >= 0 && pyBot < imgHeight) {
            image.setPixelColor(colorHex, px, pyBot);
          }
        }
      }
      // Left and Right vertical lines
      for (let i = 0; i < h; i++) {
        const py = y + i;
        if (py >= 0 && py < imgHeight) {
          const pxLeft = x + t;
          if (pxLeft >= 0 && pxLeft < imgWidth) {
            image.setPixelColor(colorHex, pxLeft, py);
          }
          const pxRight = x + w - 1 - t;
          if (pxRight >= 0 && pxRight < imgWidth) {
            image.setPixelColor(colorHex, pxRight, py);
          }
        }
      }
    }
  }

  /**
   * Fill a solid rectangle
   */
  private fillRect(
    image: any,
    x: number,
    y: number,
    w: number,
    h: number,
    colorHex: number
  ) {
    const imgWidth = image.bitmap.width;
    const imgHeight = image.bitmap.height;

    for (let i = 0; i < w; i++) {
      for (let j = 0; j < h; j++) {
        const px = x + i;
        const py = y + j;
        if (px >= 0 && px < imgWidth && py >= 0 && py < imgHeight) {
          image.setPixelColor(colorHex, px, py);
        }
      }
    }
  }

  /**
   * Render bounding boxes and labels onto the image buffer
   */
  async renderAnnotations(
    imageBuffer: Buffer,
    objects: AnnotatedObject[]
  ): Promise<Buffer> {
    try {
      const processedBuffer = await ensureJimpCompatibleBuffer(imageBuffer);
      const image = await Jimp.read(processedBuffer);
      const width = image.bitmap.width;
      const height = image.bitmap.height;

      // Load white font for label printing
      // In classic Jimp, preloaded black/white sans fonts are available
      const font = await Jimp.loadFont(Jimp.FONT_SANS_16_WHITE).catch(() => {
        // Fallback if load fails
        return null;
      });

      // Validate the bounding boxes using BoundingBoxValidator first
      const validObjects = BoundingBoxValidator.validate(objects);

      // Sort by bounding box area descending so smaller boxes are drawn on top
      const sortedObjects = [...validObjects].sort((a, b) => {
        const areaA = (a.bbox[2] - a.bbox[0]) * (a.bbox[3] - a.bbox[1]);
        const areaB = (b.bbox[2] - b.bbox[0]) * (b.bbox[3] - b.bbox[1]);
        return areaB - areaA;
      });

      for (const obj of sortedObjects) {
        // Map 0-1000 normalized coordinates back to actual pixel dimensions
        const xmin = Math.floor((obj.bbox[0] / 1000) * width);
        const ymin = Math.floor((obj.bbox[1] / 1000) * height);
        const xmax = Math.floor((obj.bbox[2] / 1000) * width);
        const ymax = Math.floor((obj.bbox[3] / 1000) * height);

        const boxWidth = xmax - xmin;
        const boxHeight = ymax - ymin;

        if (boxWidth <= 0 || boxHeight <= 0) continue;

        // Determine color based on material
        const color = MATERIAL_COLORS[obj.material] || MATERIAL_COLORS.UNKNOWN;

        // Draw bounding box
        // Bounding box thickness scales slightly with image size for better readability
        const thickness = Math.max(2, Math.floor(width / 400));
        this.drawRect(image, xmin, ymin, boxWidth, boxHeight, thickness, color);

        // Draw a neat semi-transparent background behind text or just solid background
        const text = `#${obj.id} ${obj.material}`;
        
        if (font) {
          // Jimp.measureText tells us the size of the text
          const textWidth = Jimp.measureText(font, text);
          const textHeight = Jimp.measureTextHeight(font, text, textWidth + 20);

          // Position text slightly above box, or inside box if too close to top
          const labelPadding = 4;
          const labelWidth = textWidth + labelPadding * 2;
          const labelHeight = textHeight + labelPadding * 2;

          let labelY = ymin - labelHeight;
          if (labelY < 0) {
            labelY = ymin;
          }

          // Fill header label block
          this.fillRect(image, xmin, labelY, labelWidth, labelHeight, color);

          // Print label text
          image.print(font, xmin + labelPadding, labelY + labelPadding, text);
        }
      }

      // Export as JPEG with 90 quality
      return await image.quality(90).getBufferAsync(Jimp.MIME_JPEG);
    } catch (error) {
      console.error("Renderer failed:", error);
      throw error;
    }
  }
}
