import { Injectable } from '@angular/core';
import { PDFDocument, PDFFont, PDFImage, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  ImageAnnotation,
  PageItem,
  PdfFontFamily,
  RotationDegrees,
  SourcePdf,
  TextAnnotation,
  normalizeRotation,
} from '../models/pdf.models';

export interface PdfBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MappedPdfPoint {
  x: number;
  y: number;
  rotateDeg: RotationDegrees;
}

/**
 * Maps a point (vx, vyBottom) in the visually displayed (rotated) page coordinate system
 * (origin at visual bottom-left, X right, Y up) back to the unrotated PDF page box coordinates
 * and returns the counter-clockwise PDF rotation needed so the drawn object appears upright.
 */
export function mapVisualRectToPdf(
  finalRot: RotationDegrees,
  box: PdfBox,
  vx: number,
  vyBottom: number
): MappedPdfPoint {
  switch (finalRot) {
    case 90:
      return {
        x: box.x + box.width - vyBottom,
        y: box.y + vx,
        rotateDeg: 90,
      };
    case 180:
      return {
        x: box.x + box.width - vx,
        y: box.y + box.height - vyBottom,
        rotateDeg: 180,
      };
    case 270:
      return {
        x: box.x + vyBottom,
        y: box.y + box.height - vx,
        rotateDeg: 270,
      };
    case 0:
    default:
      return {
        x: box.x + vx,
        y: box.y + vyBottom,
        rotateDeg: 0,
      };
  }
}

@Injectable({ providedIn: 'root' })
export class PdfExportService {
  async exportPages(pages: PageItem[], sources: Map<string, SourcePdf>): Promise<Uint8Array> {
    if (pages.length === 0) {
      throw new Error('No hay páginas para exportar.');
    }

    const outDoc = await PDFDocument.create();
    const loadedSources = new Map<string, PDFDocument>();
    const fontCache = new Map<string, PDFFont>();
    const imageCache = new Map<string, PDFImage>();

    const getFont = async (family: PdfFontFamily, bold: boolean): Promise<PDFFont> => {
      const key = `${family}:${bold ? 'bold' : 'regular'}`;
      const cached = fontCache.get(key);
      if (cached) {
        return cached;
      }

      let stdFont: StandardFonts;
      if (family === 'TimesRoman') {
        stdFont = bold ? StandardFonts.TimesRomanBold : StandardFonts.TimesRoman;
      } else if (family === 'Courier') {
        stdFont = bold ? StandardFonts.CourierBold : StandardFonts.Courier;
      } else {
        stdFont = bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica;
      }

      const font = await outDoc.embedFont(stdFont);
      fontCache.set(key, font);
      return font;
    };

    const getEmbeddedImage = async (dataUrl: string): Promise<PDFImage> => {
      const cached = imageCache.get(dataUrl);
      if (cached) {
        return cached;
      }

      const { mimeType, bytes } = await this.dataUrlToImageBytes(dataUrl);
      const embedded =
        mimeType === 'image/jpeg' || mimeType === 'image/jpg'
          ? await outDoc.embedJpg(bytes)
          : await outDoc.embedPng(bytes);
      imageCache.set(dataUrl, embedded);
      return embedded;
    };

    for (const pageItem of pages) {
      const source = sources.get(pageItem.sourceId);
      if (!source) {
        throw new Error(`No se encontró el archivo fuente para la página (${pageItem.sourceFileName}).`);
      }

      let srcDoc = loadedSources.get(source.id);
      if (!srcDoc) {
        srcDoc = await PDFDocument.load(source.bytes, { ignoreEncryption: true });
        loadedSources.set(source.id, srcDoc);
      }

      const [copiedPage] = await outDoc.copyPages(srcDoc, [pageItem.sourcePageIndex]);
      outDoc.addPage(copiedPage);

      const origRot = normalizeRotation(copiedPage.getRotation().angle);
      const finalRot = normalizeRotation(origRot + pageItem.rotation);
      copiedPage.setRotation(degrees(finalRot));

      let box = copiedPage.getCropBox();
      if (!box || box.width <= 0 || box.height <= 0) {
        box = copiedPage.getMediaBox();
      }

      const visW = finalRot === 90 || finalRot === 270 ? box.height : box.width;
      const visH = finalRot === 90 || finalRot === 270 ? box.width : box.height;

      for (const ann of pageItem.annotations) {
        if (ann.type === 'text') {
          await this.drawTextAnnotation(copiedPage, ann, finalRot, box, visW, visH, getFont);
        } else {
          await this.drawImageAnnotation(copiedPage, ann, finalRot, box, visW, visH, getEmbeddedImage);
        }
      }
    }

    return outDoc.save();
  }

  downloadPdf(bytes: Uint8Array, fileName: string): void {
    const cleanName = fileName.trim() || 'documento-combinado.pdf';
    const finalName = cleanName.toLowerCase().endsWith('.pdf') ? cleanName : `${cleanName}.pdf`;

    const blob = new Blob([bytes.slice()], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = finalName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private async drawImageAnnotation(
    page: ReturnType<PDFDocument['addPage']>,
    ann: ImageAnnotation,
    finalRot: RotationDegrees,
    box: PdfBox,
    visW: number,
    visH: number,
    getEmbeddedImage: (dataUrl: string) => Promise<PDFImage>
  ): Promise<void> {
    const embeddedImg = await getEmbeddedImage(ann.dataUrl);
    const drawW = Math.max(1, ann.width * visW);
    const drawH = Math.max(1, ann.height * visH);
    const vx = ann.x * visW;
    const vyBottom = visH - (ann.y + ann.height) * visH;
    const mapped = mapVisualRectToPdf(finalRot, box, vx, vyBottom);

    page.drawImage(embeddedImg, {
      x: mapped.x,
      y: mapped.y,
      width: drawW,
      height: drawH,
      rotate: degrees(mapped.rotateDeg),
    });
  }

  private async drawTextAnnotation(
    page: ReturnType<PDFDocument['addPage']>,
    ann: TextAnnotation,
    finalRot: RotationDegrees,
    box: PdfBox,
    visW: number,
    visH: number,
    getFont: (family: PdfFontFamily, bold: boolean) => Promise<PDFFont>
  ): Promise<void> {
    const content = ann.text ?? '';
    if (!content.trim()) {
      return;
    }

    const font = await getFont(ann.fontFamily, ann.bold);
    const color = this.parseHexColor(ann.color);
    const maxWidth = Math.max(ann.width * visW, ann.fontSize);
    const lines = this.wrapText(content, font, ann.fontSize, maxWidth);
    const lineHeight = ann.fontSize * 1.25;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) {
        continue;
      }
      const vx = ann.x * visW;
      const vyBaseline = visH - (ann.y * visH + ann.fontSize + i * lineHeight);
      const mapped = mapVisualRectToPdf(finalRot, box, vx, vyBaseline);

      page.drawText(line, {
        x: mapped.x,
        y: mapped.y,
        size: ann.fontSize,
        font,
        color,
        rotate: degrees(mapped.rotateDeg),
      });
    }
  }

  private wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
    const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
    const lines: string[] = [];

    for (const para of paragraphs) {
      if (para === '') {
        lines.push('');
        continue;
      }

      const words = para.split(/\s+/);
      let currentLine = '';

      for (const word of words) {
        const candidate = currentLine ? `${currentLine} ${word}` : word;
        if (this.safeWidthOfText(font, candidate, fontSize) <= maxWidth || !currentLine) {
          currentLine = candidate;
        } else {
          lines.push(currentLine);
          currentLine = word;
        }
      }

      if (currentLine) {
        lines.push(currentLine);
      }
    }

    return lines;
  }

  private safeWidthOfText(font: PDFFont, text: string, fontSize: number): number {
    try {
      return font.widthOfTextAtSize(text, fontSize);
    } catch {
      return text.length * fontSize * 0.55;
    }
  }

  private parseHexColor(hex: string) {
    const clean = (hex || '#111827').replace('#', '');
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
      const r = parseInt(clean.slice(0, 2), 16) / 255;
      const g = parseInt(clean.slice(2, 4), 16) / 255;
      const b = parseInt(clean.slice(4, 6), 16) / 255;
      return rgb(r, g, b);
    }
    return rgb(0.07, 0.09, 0.15);
  }

  private async dataUrlToImageBytes(dataUrl: string): Promise<{ mimeType: string; bytes: Uint8Array }> {
    const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      throw new Error('Formato de imagen no válido.');
    }

    const mimeType = match[1].toLowerCase();
    if (mimeType === 'image/png' || mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
      return { mimeType, bytes: this.base64ToBytes(match[2]) };
    }

    // Convert WebP or other browser-supported image formats to PNG
    const convertedPngUrl = await this.convertDataUrlToPng(dataUrl);
    const pngMatch = /^data:image\/png;base64,(.+)$/.exec(convertedPngUrl);
    if (!pngMatch) {
      throw new Error('No se pudo convertir la imagen a PNG.');
    }
    return { mimeType: 'image/png', bytes: this.base64ToBytes(pngMatch[1]) };
  }

  private base64ToBytes(base64: string): Uint8Array {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  private convertDataUrlToPng(dataUrl: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 1;
        canvas.height = img.naturalHeight || img.height || 1;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo convertir la imagen.'));
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('No se pudo cargar la imagen para exportar.'));
      img.src = dataUrl;
    });
  }
}
