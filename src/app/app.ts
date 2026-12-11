import { Component, ElementRef, HostListener, ViewChild, inject, signal } from '@angular/core';
import {
  FileText,
  Layers,
  LucideAngularModule,
  PenTool,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-angular';
import { ExportModalComponent } from './components/export-modal/export-modal.component';
import { PageEditorComponent } from './components/page-editor/page-editor.component';
import { PageGridComponent } from './components/page-grid/page-grid.component';
import { TopToolbarComponent } from './components/top-toolbar/top-toolbar.component';
import { WorkspaceStore } from './services/workspace.store';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    LucideAngularModule,
    TopToolbarComponent,
    PageGridComponent,
    PageEditorComponent,
    ExportModalComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  readonly store = inject(WorkspaceStore);

  @ViewChild('pdfFileInput') pdfFileInputRef?: ElementRef<HTMLInputElement>;

  readonly icons = { FileText, Layers, PenTool, ShieldCheck, Upload, X };
  readonly showExportModal = signal<boolean>(false);
  readonly isDraggingFiles = signal<boolean>(false);

  private dragDepth = 0;

  openFilePicker(): void {
    this.pdfFileInputRef?.nativeElement.click();
  }

  async onFilesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) {
      await this.store.addPdfFiles(files);
    }
  }

  @HostListener('window:dragenter', ['$event'])
  onWindowDragEnter(event: DragEvent): void {
    if (!this.hasFilePayload(event)) return;
    event.preventDefault();
    this.dragDepth++;
    this.isDraggingFiles.set(true);
  }

  @HostListener('window:dragover', ['$event'])
  onWindowDragOver(event: DragEvent): void {
    if (!this.hasFilePayload(event)) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  @HostListener('window:dragleave', ['$event'])
  onWindowDragLeave(event: DragEvent): void {
    if (!this.hasFilePayload(event)) return;
    event.preventDefault();
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) {
      this.isDraggingFiles.set(false);
    }
  }

  @HostListener('window:drop', ['$event'])
  async onWindowDrop(event: DragEvent): Promise<void> {
    if (!this.hasFilePayload(event)) return;
    event.preventDefault();
    this.dragDepth = 0;
    this.isDraggingFiles.set(false);

    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) {
      await this.store.addPdfFiles(files);
    }
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    const isInputFocused = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (event.key === 'Escape' && this.showExportModal()) {
      this.showExportModal.set(false);
      return;
    }

    if (isInputFocused) return;

    const mod = event.ctrlKey || event.metaKey;
    if (!mod) return;

    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) {
      event.preventDefault();
      this.store.undo();
    } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
      event.preventDefault();
      this.store.redo();
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.store.hasUnsavedChanges()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  private hasFilePayload(event: DragEvent): boolean {
    const types = event.dataTransfer?.types;
    return types ? Array.from(types).includes('Files') : false;
  }
}
