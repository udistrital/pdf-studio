import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { PageItem } from '../../models/pdf.models';
import { WorkspaceStore } from '../../services/workspace.store';
import { ExportModalComponent } from './export-modal.component';

function makePage(id: string, index = 0): PageItem {
  return {
    id,
    sourceId: 'src1',
    sourcePageIndex: index,
    sourceFileName: 'doc.pdf',
    rotation: 0,
    baseWidthPt: 595,
    baseHeightPt: 842,
    annotations: [],
  };
}

describe('ExportModalComponent', () => {
  let store: WorkspaceStore;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExportModalComponent],
    }).compileComponents();

    store = TestBed.inject(WorkspaceStore);
    store.clearWorkspace();
    store.pages.set([makePage('p1', 0), makePage('p2', 1)]);
  });

  it('shows post-export success view and starts over when clicking "Iniciar de nuevo"', async () => {
    const exportSpy = vi.spyOn(store, 'exportPdf').mockResolvedValue(true);
    const startOverSpy = vi.spyOn(store, 'startOver');

    const fixture = TestBed.createComponent(ExportModalComponent);
    const component = fixture.componentInstance;
    const closedSpy = vi.fn();
    component.closed.subscribe(closedSpy);

    fixture.detectChanges();
    await component.confirmExport();
    fixture.detectChanges();

    expect(exportSpy).toHaveBeenCalledWith('documento-combinado.pdf', false);
    expect(component.exportCompleted()).toBe(true);
    expect(closedSpy).not.toHaveBeenCalled();

    const hostEl = fixture.nativeElement as HTMLElement;
    expect(hostEl.textContent).toContain('¡PDF exportado con éxito!');

    const startOverBtn = Array.from(hostEl.querySelectorAll('button')).find((btn) =>
      btn.textContent?.includes('Iniciar de nuevo')
    );
    expect(startOverBtn).toBeTruthy();

    startOverBtn?.click();
    expect(startOverSpy).toHaveBeenCalledTimes(1);
    expect(closedSpy).toHaveBeenCalledTimes(1);
  });
});
