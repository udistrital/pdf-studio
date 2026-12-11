import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ArrowLeft,
  Bold,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  LucideAngularModule,
  Maximize2,
  PenTool,
  RotateCcw,
  RotateCw,
  Trash2,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-angular';
import {
  ImageAnnotation,
  PageItem,
  PdfAnnotation,
  PdfFontFamily,
  TextAnnotation,
  getVisualPageSize,
} from '../../models/pdf.models';
import { PdfRenderService } from '../../services/pdf-render.service';
import { WorkspaceStore } from '../../services/workspace.store';
import { SignatureModalComponent, SignatureResult } from '../signature-modal/signature-modal.component';

type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

interface DragState {
  mode: 'move' | 'resize';
  corner?: ResizeCorner;
  pageId: string;
  annId: string;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  startW: number;
  startH: number;
  isAspectLocked: boolean;
  aspectRatio: number;
  pageAspect: number;
}

@Component({
  selector: 'app-page-editor',
  standalone: true,
  imports: [FormsModule, LucideAngularModule, SignatureModalComponent],
  templateUrl: './page-editor.component.html',
})
export class PageEditorComponent implements AfterViewInit, OnDestroy {
  readonly store = inject(WorkspaceStore);
  private readonly renderService = inject(PdfRenderService);

  @ViewChild('pdfCanvas') pdfCanvasRef?: ElementRef<HTMLCanvasElement>;
  @ViewChild('viewportContainer') viewportContainerRef?: ElementRef<HTMLDivElement>;
  @ViewChild('imageInput') imageInputRef?: ElementRef<HTMLInputElement>;

  readonly icons = {
    ArrowLeft,
    Bold,
    ChevronLeft,
    ChevronRight,
    ImageIcon,
    Maximize2,
    PenTool,
    RotateCcw,
    RotateCw,
    Trash2,
    Type,
    ZoomIn,
    ZoomOut,
  };

  readonly zoom = signal<number>(1);
  readonly stageWidth = signal<number>(600);
  readonly stageHeight = signal<number>(800);
  readonly selectedAnnotationId = signal<string | null>(null);
  readonly editingTextId = signal<string | null>(null);
  readonly showSignatureModal = signal<boolean>(false);

  readonly textColorPresets = ['#111827', '#dc2626', '#2563eb', '#16a34a', '#9333ea'];
  readonly fontOptions: { label: string; value: PdfFontFamily }[] = [
    { label: 'Helvetica', value: 'Helvetica' },
    { label: 'Times Roman', value: 'TimesRoman' },
    { label: 'Courier', value: 'Courier' },
  ];

  readonly selectedAnnotation = computed<PdfAnnotation | null>(() => {
    const page = this.store.editingPage();
    const annId = this.selectedAnnotationId();
    if (!page || !annId) return null;
    return page.annotations.find((a) => a.id === annId) ?? null;
  });

  readonly selectedTextAnnotation = computed<TextAnnotation | null>(() => {
    const ann = this.selectedAnnotation();
    return ann && ann.type === 'text' ? ann : null;
  });

  readonly selectedImageAnnotation = computed<ImageAnnotation | null>(() => {
    const ann = this.selectedAnnotation();
    return ann && (ann.type === 'image' || ann.type === 'signature') ? ann : null;
  });

  readonly zoomPercent = computed(() => Math.round(this.zoom() * 100));

  private viewReady = false;
  private lastFittedPageId: string | null = null;
  private dragState: DragState | null = null;

  private readonly boundPointerMove = (e: PointerEvent) => this.onWindowPointerMove(e);
  private readonly boundPointerUp = () => this.onWindowPointerUp();

  constructor() {
    effect(() => {
      const page = this.store.editingPage();
      const currentZoom = this.zoom();

      if (!page) {
        this.selectedAnnotationId.set(null);
        this.editingTextId.set(null);
        return;
      }

      // Clear selection if annotation was removed (e.g., via undo)
      const selId = this.selectedAnnotationId();
      if (selId && !page.annotations.some((a) => a.id === selId)) {
        this.selectedAnnotationId.set(null);
        this.editingTextId.set(null);
      }

      if (this.viewReady) {
        if (this.lastFittedPageId !== page.id) {
          this.lastFittedPageId = page.id;
          queueMicrotask(() => this.fitToViewport());
          return;
        }
        queueMicrotask(() => this.renderCurrentPage(page, currentZoom));
      }
    });
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    const page = this.store.editingPage();
    if (page) {
      this.lastFittedPageId = page.id;
      this.fitToViewport();
    }
  }

  ngOnDestroy(): void {
    this.cleanupWindowListeners();
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (this.showSignatureModal()) return;
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (event.key === 'Escape' && this.editingTextId()) {
        this.editingTextId.set(null);
        (target as HTMLElement).blur();
      }
      return;
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
      const page = this.store.editingPage();
      const annId = this.selectedAnnotationId();
      if (page && annId) {
        event.preventDefault();
        this.deleteSelectedAnnotation();
      }
    } else if (event.key === 'Escape') {
      this.selectedAnnotationId.set(null);
      this.editingTextId.set(null);
    }
  }

  fitToViewport(): void {
    const page = this.store.editingPage();
    const container = this.viewportContainerRef?.nativeElement;
    if (!page || !container) return;

    const { widthPt, heightPt } = getVisualPageSize(page);
    const availW = Math.max(300, container.clientWidth - 64);
    const availH = Math.max(340, container.clientHeight - 48);
    const fitScale = Math.min(availW / widthPt, availH / heightPt, 1.6);
    const clamped = Math.max(0.4, Math.min(2.5, Math.round(fitScale * 20) / 20));

    if (this.zoom() === clamped) {
      this.renderCurrentPage(page, clamped);
    } else {
      this.zoom.set(clamped);
    }
  }

  adjustZoom(delta: number): void {
    const next = Math.max(0.4, Math.min(2.5, Math.round((this.zoom() + delta) * 20) / 20));
    this.zoom.set(next);
  }

  rotateCurrentPage(delta: 90 | -90): void {
    const page = this.store.editingPage();
    if (!page) return;
    this.store.rotatePage(page.id, delta);
  }

  addTextAnnotation(): void {
    const page = this.store.editingPage();
    if (!page) return;

    const id = this.store.createId('txt');
    const annotation: TextAnnotation = {
      id,
      type: 'text',
      x: 0.3,
      y: 0.42,
      width: 0.4,
      height: 0.08,
      text: 'Texto nuevo',
      fontSize: 18,
      fontFamily: 'Helvetica',
      color: '#111827',
      bold: false,
    };

    this.store.addAnnotation(page.id, annotation);
    this.selectedAnnotationId.set(id);
    this.editingTextId.set(id);
    setTimeout(() => this.focusTextarea(id), 30);
  }

  triggerImageUpload(): void {
    this.imageInputRef?.nativeElement.click();
  }

  onImageFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 300;
        const h = img.naturalHeight || 200;
        const aspectRatio = w / h;

        let finalUrl = rawUrl;
        if (!/^data:image\/(png|jpeg|jpg);base64,/i.test(rawUrl)) {
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            finalUrl = canvas.toDataURL('image/png');
          }
        }

        this.insertImageLikeAnnotation('image', finalUrl, aspectRatio, file.name);
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  }

  onSignatureInserted(result: SignatureResult): void {
    this.showSignatureModal.set(false);
    this.insertImageLikeAnnotation('signature', result.dataUrl, result.aspectRatio, result.label);
  }

  updateSelectedText(patch: Partial<TextAnnotation>): void {
    const page = this.store.editingPage();
    const ann = this.selectedTextAnnotation();
    if (!page || !ann) return;
    this.store.updateAnnotation(page.id, ann.id, patch);
  }

  onTextContentChange(annId: string, newText: string): void {
    const page = this.store.editingPage();
    if (!page) return;
    this.store.updateAnnotationLive(page.id, annId, { text: newText });
  }

  startInlineTextEdit(ann: TextAnnotation, event: MouseEvent): void {
    event.stopPropagation();
    this.selectedAnnotationId.set(ann.id);
    this.editingTextId.set(ann.id);
    setTimeout(() => this.focusTextarea(ann.id), 20);
  }

  finishInlineTextEdit(): void {
    this.store.commitAnnotationTransaction();
    this.editingTextId.set(null);
  }

  onTextareaFocus(): void {
    this.store.beginAnnotationTransaction();
  }

  deleteSelectedAnnotation(): void {
    const page = this.store.editingPage();
    const annId = this.selectedAnnotationId();
    if (!page || !annId) return;
    this.store.deleteAnnotation(page.id, annId);
    this.selectedAnnotationId.set(null);
    this.editingTextId.set(null);
  }

  onStageBackgroundClick(): void {
    if (this.editingTextId()) {
      this.finishInlineTextEdit();
    }
    this.selectedAnnotationId.set(null);
  }

  onAnnotationPointerDown(event: PointerEvent, ann: PdfAnnotation): void {
    if (this.editingTextId() === ann.id) {
      event.stopPropagation();
      return;
    }

    event.stopPropagation();
    event.preventDefault();

    if (this.editingTextId()) {
      this.finishInlineTextEdit();
    }

    const page = this.store.editingPage();
    if (!page) return;

    this.selectedAnnotationId.set(ann.id);
    this.startDrag('move', undefined, event, page, ann);
  }

  onResizePointerDown(event: PointerEvent, ann: PdfAnnotation, corner: ResizeCorner): void {
    event.stopPropagation();
    event.preventDefault();

    const page = this.store.editingPage();
    if (!page) return;

    this.selectedAnnotationId.set(ann.id);
    this.startDrag('resize', corner, event, page, ann);
  }

  getCssFontFamily(family: PdfFontFamily): string {
    switch (family) {
      case 'TimesRoman':
        return '"Times New Roman", Times, serif';
      case 'Courier':
        return '"Courier New", Courier, monospace';
      case 'Helvetica':
      default:
        return 'Helvetica, Arial, sans-serif';
    }
  }

  getScaledFontSizePx(fontSizePt: number): number {
    const page = this.store.editingPage();
    if (!page) return fontSizePt;
    const { widthPt } = getVisualPageSize(page);
    if (widthPt <= 0) return fontSizePt;
    return fontSizePt * (this.stageWidth() / widthPt);
  }

  private insertImageLikeAnnotation(
    type: 'image' | 'signature',
    dataUrl: string,
    aspectRatio: number,
    label?: string
  ): void {
    const page = this.store.editingPage();
    if (!page) return;

    const { widthPt, heightPt } = getVisualPageSize(page);
    const pageAspect = widthPt / heightPt;

    let normW = type === 'signature' ? 0.28 : 0.32;
    let normH = (normW * pageAspect) / aspectRatio;
    if (normH > 0.45) {
      normH = 0.45;
      normW = (normH * aspectRatio) / pageAspect;
    }

    const id = this.store.createId(type === 'signature' ? 'sig' : 'img');
    const annotation: ImageAnnotation = {
      id,
      type,
      x: Math.max(0.05, (1 - normW) / 2),
      y: Math.max(0.05, (1 - normH) / 2),
      width: normW,
      height: normH,
      dataUrl,
      aspectRatio,
      label,
    };

    this.store.addAnnotation(page.id, annotation);
    this.selectedAnnotationId.set(id);
    this.editingTextId.set(null);
  }

  private startDrag(
    mode: 'move' | 'resize',
    corner: ResizeCorner | undefined,
    event: PointerEvent,
    page: PageItem,
    ann: PdfAnnotation
  ): void {
    const { widthPt, heightPt } = getVisualPageSize(page);
    const isAspectLocked = ann.type === 'image' || ann.type === 'signature';
    const aspectRatio = isAspectLocked ? ann.aspectRatio : 1;

    this.store.beginAnnotationTransaction();
    this.dragState = {
      mode,
      corner,
      pageId: page.id,
      annId: ann.id,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: ann.x,
      startY: ann.y,
      startW: ann.width,
      startH: ann.height,
      isAspectLocked,
      aspectRatio,
      pageAspect: widthPt / heightPt,
    };

    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
  }

  private onWindowPointerMove(event: PointerEvent): void {
    const drag = this.dragState;
    if (!drag) return;

    const wPx = Math.max(1, this.stageWidth());
    const hPx = Math.max(1, this.stageHeight());
    const dx = (event.clientX - drag.startClientX) / wPx;
    const dy = (event.clientY - drag.startClientY) / hPx;

    if (drag.mode === 'move') {
      const nextX = this.clamp(drag.startX + dx, 0, Math.max(0, 1 - drag.startW));
      const nextY = this.clamp(drag.startY + dy, 0, Math.max(0, 1 - drag.startH));
      this.store.updateAnnotationLive(drag.pageId, drag.annId, { x: nextX, y: nextY });
      return;
    }

    const corner = drag.corner ?? 'se';
    const minW = 0.05;
    const minH = 0.03;

    const anchorRight = drag.startX + drag.startW;
    const anchorBottom = drag.startY + drag.startH;

    let rawW = corner.includes('e') ? drag.startW + dx : drag.startW - dx;
    let rawH = corner.includes('s') ? drag.startH + dy : drag.startH - dy;

    if (drag.isAspectLocked) {
      rawW = Math.max(minW, rawW);
      rawH = (rawW * drag.pageAspect) / drag.aspectRatio;

      const maxW = corner.includes('e') ? 1 - drag.startX : anchorRight;
      const maxH = corner.includes('s') ? 1 - drag.startY : anchorBottom;

      if (rawW > maxW) {
        rawW = maxW;
        rawH = (rawW * drag.pageAspect) / drag.aspectRatio;
      }
      if (rawH > maxH) {
        rawH = maxH;
        rawW = (rawH * drag.aspectRatio) / drag.pageAspect;
      }
    } else {
      const maxW = corner.includes('e') ? 1 - drag.startX : anchorRight;
      const maxH = corner.includes('s') ? 1 - drag.startY : anchorBottom;
      rawW = this.clamp(rawW, minW, maxW);
      rawH = this.clamp(rawH, minH, maxH);
    }

    const nextX = corner.includes('w') ? anchorRight - rawW : drag.startX;
    const nextY = corner.includes('n') ? anchorBottom - rawH : drag.startY;

    this.store.updateAnnotationLive(drag.pageId, drag.annId, {
      x: nextX,
      y: nextY,
      width: rawW,
      height: rawH,
    });
  }

  private onWindowPointerUp(): void {
    if (!this.dragState) return;
    this.dragState = null;
    this.cleanupWindowListeners();
    this.store.commitAnnotationTransaction();
  }

  private cleanupWindowListeners(): void {
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
  }

  private async renderCurrentPage(page: PageItem, scale: number): Promise<void> {
    const canvas = this.pdfCanvasRef?.nativeElement;
    const source = this.store.sources.get(page.sourceId);
    if (!canvas || !source) return;

    try {
      const size = await this.renderService.renderPageToCanvas(
        page.sourceId,
        source.bytes,
        page.sourcePageIndex,
        page.rotation,
        scale,
        canvas
      );
      this.stageWidth.set(size.width);
      this.stageHeight.set(size.height);
    } catch {
      this.store.showToast('No se pudo renderizar esta página.', 'error');
    }
  }

  private focusTextarea(annId: string): void {
    const el = document.querySelector<HTMLTextAreaElement>(
      `textarea[data-ann-id="${annId}"]`
    );
    if (el) {
      el.focus();
      el.select();
    }
  }

  private clamp(val: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, val));
  }
}
