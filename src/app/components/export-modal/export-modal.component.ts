import { Component, EventEmitter, OnInit, Output, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Check, Download, FileText, LucideAngularModule, RotateCcw, X } from 'lucide-angular';
import { WorkspaceStore } from '../../services/workspace.store';

@Component({
  selector: 'app-export-modal',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  templateUrl: './export-modal.component.html',
})
export class ExportModalComponent implements OnInit {
  readonly store = inject(WorkspaceStore);

  @Output() readonly closed = new EventEmitter<void>();

  readonly icons = { Check, Download, FileText, RotateCcw, X };

  readonly fileName = signal<string>('documento-combinado.pdf');
  readonly onlySelected = signal<boolean>(false);
  readonly exportCompleted = signal<boolean>(false);
  readonly exportedFileName = signal<string>('');
  readonly exportedPageCount = signal<number>(0);

  readonly targetPages = computed(() =>
    this.onlySelected() ? this.store.selectedPages() : this.store.pages()
  );

  readonly annotationCount = computed(() =>
    this.targetPages().reduce((sum, p) => sum + p.annotations.length, 0)
  );

  readonly sourceCount = computed(() => {
    const ids = new Set(this.targetPages().map((p) => p.sourceId));
    return ids.size;
  });

  ngOnInit(): void {
    this.fileName.set(this.store.exportFileName());
    if (this.store.selectedCount() > 0 && this.store.selectedCount() < this.store.totalPages()) {
      this.onlySelected.set(true);
    }
  }

  async confirmExport(): Promise<void> {
    const count = this.targetPages().length;
    const cleanName = this.fileName().trim() || 'documento-combinado.pdf';
    const finalName = cleanName.toLowerCase().endsWith('.pdf') ? cleanName : `${cleanName}.pdf`;

    const ok = await this.store.exportPdf(this.fileName(), this.onlySelected());
    if (ok) {
      this.exportedPageCount.set(count);
      this.exportedFileName.set(finalName);
      this.exportCompleted.set(true);
    }
  }

  startOver(): void {
    this.store.startOver();
    this.closed.emit();
  }

  exportAgain(): void {
    this.exportCompleted.set(false);
  }
}
