import { Injectable } from '@angular/core';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { RotationDegrees } from '../models/pdf.models';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';

export interface SourceMetadata {
  pageCount: number;
  pageSizes: { width: number; height: number }[];
}

@Injectable({ providedIn: 'root' })
export class PdfRenderService {
  private readonly docCache = new Map<
    string,
    { loadingTask: PDFDocumentLoadingTask; docPromise: Promise<PDFDocumentProxy> }
  >();
  private readonly thumbnailCache = new Map<string, string>();
  private readonly activeRenderTasks = new WeakMap<HTMLCanvasElement, RenderTask>();

  private getDocument(sourceId: string, bytes: Uint8Array): Promise<PDFDocumentProxy> {
    const existing = this.docCache.get(sourceId);
    if (existing) {
      return existing.docPromise;
    }

    // Pass bytes.slice() so PDF.js worker transfer never detaches the source Uint8Array.
    const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
    const docPromise = loadingTask.promise.catch((err) => {
      this.docCache.delete(sourceId);
      throw err;
    });
    this.docCache.set(sourceId, { loadingTask, docPromise });
    return docPromise;
  }

  async loadSourceMetadata(sourceId: string, bytes: Uint8Array): Promise<SourceMetadata> {
    const doc = await this.getDocument(sourceId, bytes);
    const pageCount = doc.numPages;
    const pageSizes: { width: number; height: number }[] = [];

    for (let i = 1; i <= pageCount; i++) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      pageSizes.push({ width: viewport.width, height: viewport.height });
    }

    return { pageCount, pageSizes };
  }

  async renderThumbnail(
    sourceId: string,
    bytes: Uint8Array,
    pageIndex: number,
    rotation: RotationDegrees,
    targetWidth = 260
  ): Promise<string> {
    const cacheKey = `${sourceId}:${pageIndex}:${rotation}:${targetWidth}`;
    const cached = this.thumbnailCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const doc = await this.getDocument(sourceId, bytes);
    const page = await doc.getPage(pageIndex + 1);
    const totalRotation = (page.rotate + rotation) % 360;
    const baseViewport = page.getViewport({ scale: 1, rotation: totalRotation });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = (targetWidth / baseViewport.width) * dpr;
    const viewport = page.getViewport({ scale, rotation: totalRotation });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto 2D para miniaturas.');
    }

    await page.render({
      canvas,
      canvasContext: ctx,
      viewport,
      background: '#ffffff',
    }).promise;

    const dataUrl = canvas.toDataURL('image/png');
    this.thumbnailCache.set(cacheKey, dataUrl);
    return dataUrl;
  }

  async renderPageToCanvas(
    sourceId: string,
    bytes: Uint8Array,
    pageIndex: number,
    rotation: RotationDegrees,
    scale: number,
    canvas: HTMLCanvasElement
  ): Promise<{ width: number; height: number }> {
    const previousTask = this.activeRenderTasks.get(canvas);
    if (previousTask) {
      try {
        previousTask.cancel();
      } catch {
        // Ignore cancellation errors
      }
      this.activeRenderTasks.delete(canvas);
    }

    const doc = await this.getDocument(sourceId, bytes);
    const page = await doc.getPage(pageIndex + 1);
    const totalRotation = (page.rotate + rotation) % 360;
    const cssViewport = page.getViewport({ scale, rotation: totalRotation });

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const cssWidth = Math.max(1, Math.round(cssViewport.width));
    const cssHeight = Math.max(1, Math.round(cssViewport.height));

    canvas.width = Math.max(1, Math.round(cssViewport.width * dpr));
    canvas.height = Math.max(1, Math.round(cssViewport.height * dpr));
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el contexto 2D del lienzo.');
    }

    const renderTask = page.render({
      canvas,
      canvasContext: ctx,
      viewport: cssViewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      background: '#ffffff',
    });

    this.activeRenderTasks.set(canvas, renderTask);

    try {
      await renderTask.promise;
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'name' in err && err.name === 'RenderingCancelledException') {
        return { width: cssWidth, height: cssHeight };
      }
      throw err;
    } finally {
      if (this.activeRenderTasks.get(canvas) === renderTask) {
        this.activeRenderTasks.delete(canvas);
      }
    }

    return { width: cssWidth, height: cssHeight };
  }

  disposeSource(sourceId: string): void {
    const entry = this.docCache.get(sourceId);
    if (entry) {
      this.docCache.delete(sourceId);
      entry.loadingTask.destroy().catch(() => undefined);
    }
    for (const key of this.thumbnailCache.keys()) {
      if (key.startsWith(`${sourceId}:`)) {
        this.thumbnailCache.delete(key);
      }
    }
  }

  disposeAll(): void {
    for (const entry of this.docCache.values()) {
      entry.loadingTask.destroy().catch(() => undefined);
    }
    this.docCache.clear();
    this.thumbnailCache.clear();
  }
}
