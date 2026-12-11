import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { Component, EventEmitter, Output, effect, inject, signal } from '@angular/core';
import {
  Check,
  Copy,
  GripVertical,
  Layers,
  LucideAngularModule,
  Pencil,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-angular';
import { PageItem } from '../../models/pdf.models';
import { PdfRenderService } from '../../services/pdf-render.service';
import { WorkspaceStore } from '../../services/workspace.store';

@Component({
  selector: 'app-page-grid',
  standalone: true,
  imports: [DragDropModule, LucideAngularModule],
  templateUrl: './page-grid.component.html',
})
export class PageGridComponent {
  readonly store = inject(WorkspaceStore);
  private readonly renderService = inject(PdfRenderService);

  @Output() readonly requestAddPdfs = new EventEmitter<void>();

  readonly icons = {
    Check,
    Copy,
    GripVertical,
    Layers,
    Pencil,
    Plus,
    RotateCcw,
    RotateCw,
    Trash2,
  };

  readonly thumbnails = signal<Record<string, string>>({});
  private readonly inflightKeys = new Set<string>();

  constructor() {
    effect(() => {
      const pages = this.store.pages();
      for (const page of pages) {
        this.ensureThumbnail(page);
      }
    });
  }

  thumbKey(page: PageItem): string {
    return `${page.sourceId}:${page.sourcePageIndex}:${page.rotation}`;
  }

  getThumbnail(page: PageItem): string | null {
    return this.thumbnails()[this.thumbKey(page)] ?? null;
  }

  onDrop(event: CdkDragDrop<PageItem[]>): void {
    if (event.previousIndex !== event.currentIndex) {
      this.store.reorderPages(event.previousIndex, event.currentIndex);
    }
  }

  private async ensureThumbnail(page: PageItem): Promise<void> {
    const key = this.thumbKey(page);
    if (this.thumbnails()[key] || this.inflightKeys.has(key)) {
      return;
    }

    const source = this.store.sources.get(page.sourceId);
    if (!source) return;

    this.inflightKeys.add(key);
    try {
      const dataUrl = await this.renderService.renderThumbnail(
        page.sourceId,
        source.bytes,
        page.sourcePageIndex,
        page.rotation
      );
      this.thumbnails.update((map) => ({ ...map, [key]: dataUrl }));
    } catch {
      // Render errors are surfaced gracefully via fallback placeholder
    } finally {
      this.inflightKeys.delete(key);
    }
  }
}
