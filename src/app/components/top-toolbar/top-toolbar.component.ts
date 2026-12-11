import { Component, EventEmitter, Output, inject } from '@angular/core';
import {
  Check,
  Download,
  FileText,
  LucideAngularModule,
  Moon,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Square,
  Sun,
  Trash2,
  Undo2,
} from 'lucide-angular';
import { WorkspaceStore } from '../../services/workspace.store';

@Component({
  selector: 'app-top-toolbar',
  standalone: true,
  imports: [LucideAngularModule],
  templateUrl: './top-toolbar.component.html',
})
export class TopToolbarComponent {
  readonly store = inject(WorkspaceStore);

  @Output() readonly requestAddPdfs = new EventEmitter<void>();
  @Output() readonly requestExport = new EventEmitter<void>();

  readonly icons = {
    FileText,
    ShieldCheck,
    Undo2,
    Redo2,
    RotateCcw,
    RotateCw,
    Trash2,
    Plus,
    Sun,
    Moon,
    Download,
    Check,
    Square,
  };

  toggleSelectAll(): void {
    if (this.store.selectedCount() === this.store.totalPages() && this.store.totalPages() > 0) {
      this.store.clearSelection();
    } else {
      this.store.selectAll();
    }
  }
}
