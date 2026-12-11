import { Injectable, computed, inject, signal } from '@angular/core';
import {
  PageItem,
  PdfAnnotation,
  SavedSignature,
  SourcePdf,
  ToastMessage,
  normalizeRotation,
} from '../models/pdf.models';
import { PdfExportService } from './pdf-export.service';
import { PdfRenderService } from './pdf-render.service';

const MAX_HISTORY = 50;
const THEME_STORAGE_KEY = 'pdf-studio-dark-mode';

@Injectable({ providedIn: 'root' })
export class WorkspaceStore {
  private readonly renderService = inject(PdfRenderService);
  private readonly exportService = inject(PdfExportService);

  readonly sources = new Map<string, SourcePdf>();

  readonly pages = signal<PageItem[]>([]);
  readonly past = signal<PageItem[][]>([]);
  readonly future = signal<PageItem[][]>([]);
  readonly selectedPageIds = signal<Set<string>>(new Set());
  readonly editingPageId = signal<string | null>(null);
  readonly savedSignatures = signal<SavedSignature[]>([]);
  readonly exportFileName = signal<string>('documento-combinado.pdf');
  readonly hasUnsavedChanges = signal<boolean>(false);
  readonly hasExported = signal<boolean>(false);
  readonly isLoading = signal<boolean>(false);
  readonly isExporting = signal<boolean>(false);
  readonly darkMode = signal<boolean>(this.readInitialDarkMode());
  readonly toast = signal<ToastMessage | null>(null);

  readonly canUndo = computed(() => this.past().length > 0);
  readonly canRedo = computed(() => this.future().length > 0);
  readonly totalPages = computed(() => this.pages().length);
  readonly selectedCount = computed(() => this.selectedPageIds().size);
  readonly selectedPages = computed(() => {
    const selected = this.selectedPageIds();
    return this.pages().filter((p) => selected.has(p.id));
  });
  readonly editingPageIndex = computed(() => {
    const id = this.editingPageId();
    if (!id) return -1;
    return this.pages().findIndex((p) => p.id === id);
  });
  readonly editingPage = computed(() => {
    const idx = this.editingPageIndex();
    return idx >= 0 ? this.pages()[idx] : null;
  });

  private transactionSnapshot: PageItem[] | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.applyDarkModeClass(this.darkMode());
  }

  toggleDarkMode(): void {
    const next = !this.darkMode();
    this.darkMode.set(next);
    this.applyDarkModeClass(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
  }

  showToast(message: string, type: ToastMessage['type'] = 'info', durationMs = 3500): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toast.set({ message, type });
    this.toastTimer = setTimeout(() => {
      this.toast.set(null);
      this.toastTimer = null;
    }, durationMs);
  }

  dismissToast(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toast.set(null);
  }

  async addPdfFiles(files: File[]): Promise<void> {
    const pdfFiles = files.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );

    if (pdfFiles.length === 0) {
      this.showToast('Selecciona uno o más archivos PDF válidos.', 'error');
      return;
    }

    this.isLoading.set(true);
    const newlyLoadedSourceIds: string[] = [];

    try {
      const addedPages: PageItem[] = [];
      const hadPages = this.pages().length > 0;

      for (const file of pdfFiles) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const sourceId = this.createId('src');
        const metadata = await this.renderService.loadSourceMetadata(sourceId, bytes);

        const sourcePdf: SourcePdf = {
          id: sourceId,
          name: file.name,
          bytes,
          pageCount: metadata.pageCount,
          fileSize: file.size,
        };
        this.sources.set(sourceId, sourcePdf);
        newlyLoadedSourceIds.push(sourceId);

        for (let i = 0; i < metadata.pageCount; i++) {
          const size = metadata.pageSizes[i];
          addedPages.push({
            id: this.createId('pg'),
            sourceId,
            sourcePageIndex: i,
            sourceFileName: file.name,
            rotation: 0,
            baseWidthPt: size.width,
            baseHeightPt: size.height,
            annotations: [],
          });
        }
      }

      if (addedPages.length > 0) {
        this.commitMutation((current) => [...current, ...addedPages]);
        if (!hadPages && pdfFiles.length === 1) {
          const base = pdfFiles[0].name.replace(/\.pdf$/i, '');
          this.exportFileName.set(`${base}-editado.pdf`);
        } else if (!hadPages && pdfFiles.length > 1) {
          this.exportFileName.set('documento-combinado.pdf');
        }
        this.showToast(
          pdfFiles.length === 1
            ? `Se añadió "${pdfFiles[0].name}" (${addedPages.length} ${addedPages.length === 1 ? 'página' : 'páginas'}).`
            : `Se añadieron ${pdfFiles.length} PDFs (${addedPages.length} páginas en total).`,
          'success'
        );
      }
    } catch (err) {
      for (const srcId of newlyLoadedSourceIds) {
        this.sources.delete(srcId);
        this.renderService.disposeSource(srcId);
      }
      const message =
        err instanceof Error && err.message
          ? `Error al leer el PDF: ${err.message}`
          : 'No se pudo procesar el archivo PDF. Verifica que no esté dañado o cifrado.';
      this.showToast(message, 'error', 5000);
    } finally {
      this.isLoading.set(false);
    }
  }

  reorderPages(fromIndex: number, toIndex: number): void {
    const current = this.pages();
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= current.length ||
      toIndex >= current.length
    ) {
      return;
    }

    this.commitMutation((list) => {
      const copy = [...list];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return copy;
    });
  }

  rotatePage(pageId: string, delta: 90 | -90): void {
    this.commitMutation((list) =>
      list.map((page) =>
        page.id === pageId
          ? { ...page, rotation: normalizeRotation(page.rotation + delta) }
          : page
      )
    );
  }

  rotateSelectedPages(delta: 90 | -90): void {
    const selected = this.selectedPageIds();
    if (selected.size === 0) return;

    this.commitMutation((list) =>
      list.map((page) =>
        selected.has(page.id)
          ? { ...page, rotation: normalizeRotation(page.rotation + delta) }
          : page
      )
    );
  }

  duplicatePage(pageId: string): void {
    const current = this.pages();
    const index = current.findIndex((p) => p.id === pageId);
    if (index < 0) return;

    const target = current[index];
    const clonedPage: PageItem = {
      ...target,
      id: this.createId('pg'),
      annotations: target.annotations.map((ann) => ({
        ...ann,
        id: this.createId('ann'),
      })),
    };

    this.commitMutation((list) => {
      const copy = [...list];
      copy.splice(index + 1, 0, clonedPage);
      return copy;
    });
  }

  deletePage(pageId: string): void {
    this.commitMutation((list) => list.filter((p) => p.id !== pageId));
    const selected = new Set(this.selectedPageIds());
    if (selected.delete(pageId)) {
      this.selectedPageIds.set(selected);
    }
    if (this.editingPageId() === pageId) {
      this.editingPageId.set(null);
    }
  }

  deleteSelectedPages(): void {
    const selected = this.selectedPageIds();
    if (selected.size === 0) return;

    this.commitMutation((list) => list.filter((p) => !selected.has(p.id)));
    if (this.editingPageId() && selected.has(this.editingPageId()!)) {
      this.editingPageId.set(null);
    }
    this.selectedPageIds.set(new Set());
  }

  toggleSelectPage(pageId: string): void {
    const next = new Set(this.selectedPageIds());
    if (next.has(pageId)) {
      next.delete(pageId);
    } else {
      next.add(pageId);
    }
    this.selectedPageIds.set(next);
  }

  selectAll(): void {
    this.selectedPageIds.set(new Set(this.pages().map((p) => p.id)));
  }

  clearSelection(): void {
    this.selectedPageIds.set(new Set());
  }

  openEditor(pageId: string): void {
    if (this.pages().some((p) => p.id === pageId)) {
      this.editingPageId.set(pageId);
    }
  }

  closeEditor(): void {
    this.editingPageId.set(null);
  }

  navigateEditor(delta: -1 | 1): void {
    const idx = this.editingPageIndex();
    const list = this.pages();
    if (idx < 0) return;
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < list.length) {
      this.editingPageId.set(list[nextIdx].id);
    }
  }

  addAnnotation(pageId: string, annotation: PdfAnnotation): void {
    this.commitMutation((list) =>
      list.map((page) =>
        page.id === pageId
          ? { ...page, annotations: [...page.annotations, annotation] }
          : page
      )
    );
  }

  beginAnnotationTransaction(): void {
    if (!this.transactionSnapshot) {
      this.transactionSnapshot = this.clonePages(this.pages());
    }
  }

  updateAnnotationLive(pageId: string, annotationId: string, patch: Partial<PdfAnnotation>): void {
    this.pages.update((list) =>
      list.map((page) => {
        if (page.id !== pageId) return page;
        return {
          ...page,
          annotations: page.annotations.map((ann) =>
            ann.id === annotationId ? ({ ...ann, ...patch } as PdfAnnotation) : ann
          ),
        };
      })
    );
  }

  commitAnnotationTransaction(): void {
    if (!this.transactionSnapshot) return;
    const before = this.transactionSnapshot;
    this.transactionSnapshot = null;

    if (JSON.stringify(before) === JSON.stringify(this.pages())) {
      return;
    }

    this.pushPast(before);
    this.future.set([]);
    this.hasUnsavedChanges.set(true);
  }

  updateAnnotation(pageId: string, annotationId: string, patch: Partial<PdfAnnotation>): void {
    this.commitMutation((list) =>
      list.map((page) => {
        if (page.id !== pageId) return page;
        return {
          ...page,
          annotations: page.annotations.map((ann) =>
            ann.id === annotationId ? ({ ...ann, ...patch } as PdfAnnotation) : ann
          ),
        };
      })
    );
  }

  deleteAnnotation(pageId: string, annotationId: string): void {
    this.commitMutation((list) =>
      list.map((page) =>
        page.id === pageId
          ? {
              ...page,
              annotations: page.annotations.filter((ann) => ann.id !== annotationId),
            }
          : page
      )
    );
  }

  addSavedSignature(signature: SavedSignature): void {
    this.savedSignatures.update((list) => [signature, ...list]);
  }

  deleteSavedSignature(id: string): void {
    this.savedSignatures.update((list) => list.filter((s) => s.id !== id));
  }

  undo(): void {
    const pastStack = this.past();
    if (pastStack.length === 0) return;

    const previous = pastStack[pastStack.length - 1];
    const currentSnapshot = this.clonePages(this.pages());

    this.past.set(pastStack.slice(0, -1));
    this.future.update((f) => [currentSnapshot, ...f].slice(0, MAX_HISTORY));
    this.pages.set(this.clonePages(previous));
    this.reconcileSelectionAndEditor();
    this.hasUnsavedChanges.set(this.pages().length > 0);
  }

  redo(): void {
    const futureStack = this.future();
    if (futureStack.length === 0) return;

    const next = futureStack[0];
    const currentSnapshot = this.clonePages(this.pages());

    this.future.set(futureStack.slice(1));
    this.pushPast(currentSnapshot);
    this.pages.set(this.clonePages(next));
    this.reconcileSelectionAndEditor();
    this.hasUnsavedChanges.set(this.pages().length > 0);
  }

  async exportPdf(fileName: string, onlySelected: boolean): Promise<boolean> {
    const pagesToExport = onlySelected ? this.selectedPages() : this.pages();
    if (pagesToExport.length === 0) {
      this.showToast('No hay páginas seleccionadas para exportar.', 'error');
      return false;
    }

    this.isExporting.set(true);
    try {
      const cleanName = fileName.trim() || 'documento-combinado.pdf';
      this.exportFileName.set(cleanName);
      const pdfBytes = await this.exportService.exportPages(pagesToExport, this.sources);
      this.exportService.downloadPdf(pdfBytes, cleanName);
      if (!onlySelected) {
        this.hasUnsavedChanges.set(false);
      }
      this.hasExported.set(true);
      this.showToast('PDF exportado y descargado correctamente.', 'success');
      return true;
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? `Error al exportar: ${err.message}`
          : 'Ocurrió un error al generar el PDF.';
      this.showToast(message, 'error', 5000);
      return false;
    } finally {
      this.isExporting.set(false);
    }
  }

  clearWorkspace(): void {
    this.pages.set([]);
    this.past.set([]);
    this.future.set([]);
    this.selectedPageIds.set(new Set());
    this.editingPageId.set(null);
    this.exportFileName.set('documento-combinado.pdf');
    this.hasUnsavedChanges.set(false);
    this.hasExported.set(false);
    this.sources.clear();
    this.renderService.disposeAll();
  }

  startOver(): void {
    this.clearWorkspace();
    this.showToast('Espacio de trabajo reiniciado. Listo para nuevos PDFs.', 'info');
  }

  createId(prefix: string): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
    }
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }

  private commitMutation(mutator: (current: PageItem[]) => PageItem[]): void {
    const before = this.clonePages(this.pages());
    const after = mutator(this.clonePages(before));
    this.pushPast(before);
    this.future.set([]);
    this.pages.set(after);
    this.hasUnsavedChanges.set(after.length > 0);
  }

  private pushPast(snapshot: PageItem[]): void {
    this.past.update((stack) => [...stack, snapshot].slice(-MAX_HISTORY));
  }

  private reconcileSelectionAndEditor(): void {
    const validIds = new Set(this.pages().map((p) => p.id));
    const filteredSelected = new Set(
      [...this.selectedPageIds()].filter((id) => validIds.has(id))
    );
    this.selectedPageIds.set(filteredSelected);

    const editingId = this.editingPageId();
    if (editingId && !validIds.has(editingId)) {
      this.editingPageId.set(null);
    }
  }

  private clonePages(pages: PageItem[]): PageItem[] {
    return pages.map((p) => ({
      ...p,
      annotations: p.annotations.map((ann) => ({ ...ann })),
    }));
  }

  private readInitialDarkMode(): boolean {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === '1') return true;
      if (stored === '0') return false;
      return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  }

  private applyDarkModeClass(isDark: boolean): void {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', isDark);
    }
  }
}
