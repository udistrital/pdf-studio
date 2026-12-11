export type RotationDegrees = 0 | 90 | 180 | 270;

export type PdfFontFamily = 'Helvetica' | 'TimesRoman' | 'Courier';

export interface SourcePdf {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  fileSize: number;
}

export interface BaseAnnotation {
  id: string;
  /** Normalized 0..1 relative to the visually displayed (rotated) page width, left edge */
  x: number;
  /** Normalized 0..1 relative to the visually displayed (rotated) page height, top edge */
  y: number;
  /** Normalized 0..1 width */
  width: number;
  /** Normalized 0..1 height */
  height: number;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  text: string;
  fontSize: number;
  fontFamily: PdfFontFamily;
  color: string;
  bold: boolean;
}

export interface ImageAnnotation extends BaseAnnotation {
  type: 'image' | 'signature';
  dataUrl: string;
  aspectRatio: number;
  label?: string;
}

export type PdfAnnotation = TextAnnotation | ImageAnnotation;

export interface PageItem {
  id: string;
  sourceId: string;
  sourcePageIndex: number;
  sourceFileName: string;
  rotation: RotationDegrees;
  /** Natural visual width in PDF points at rotation === 0 */
  baseWidthPt: number;
  /** Natural visual height in PDF points at rotation === 0 */
  baseHeightPt: number;
  annotations: PdfAnnotation[];
}

export interface SavedSignature {
  id: string;
  name: string;
  dataUrl: string;
  aspectRatio: number;
}

export interface ToastMessage {
  message: string;
  type: 'info' | 'success' | 'error';
}

export function getVisualPageSize(page: PageItem): { widthPt: number; heightPt: number } {
  if (page.rotation === 90 || page.rotation === 270) {
    return { widthPt: page.baseHeightPt, heightPt: page.baseWidthPt };
  }
  return { widthPt: page.baseWidthPt, heightPt: page.baseHeightPt };
}

export function normalizeRotation(deg: number): RotationDegrees {
  const mod = ((deg % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) {
    return mod;
  }
  return 0;
}
