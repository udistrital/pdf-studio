import { TestBed } from '@angular/core/testing';
import { PageItem } from '../models/pdf.models';
import { WorkspaceStore } from './workspace.store';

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

describe('WorkspaceStore', () => {
  let store: WorkspaceStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(WorkspaceStore);
    store.clearWorkspace();
  });

  it('reorders, rotates, duplicates, and deletes pages with full undo/redo support', () => {
    store.pages.set([makePage('p1', 0), makePage('p2', 1), makePage('p3', 2)]);

    store.reorderPages(0, 2);
    expect(store.pages().map((p) => p.id)).toEqual(['p2', 'p3', 'p1']);
    expect(store.hasUnsavedChanges()).toBe(true);
    expect(store.canUndo()).toBe(true);

    store.rotatePage('p2', 90);
    expect(store.pages()[0].rotation).toBe(90);

    store.duplicatePage('p2');
    expect(store.pages().length).toBe(4);
    expect(store.pages()[1].sourcePageIndex).toBe(1);

    store.deletePage('p3');
    expect(store.pages().length).toBe(3);
    expect(store.pages().some((p) => p.id === 'p3')).toBe(false);

    store.undo();
    expect(store.pages().some((p) => p.id === 'p3')).toBe(true);

    store.redo();
    expect(store.pages().some((p) => p.id === 'p3')).toBe(false);
  });

  it('manages selection and batch operations', () => {
    store.pages.set([makePage('p1', 0), makePage('p2', 1)]);
    store.toggleSelectPage('p1');
    expect(store.selectedCount()).toBe(1);

    store.rotateSelectedPages(-90);
    expect(store.pages()[0].rotation).toBe(270);
    expect(store.pages()[1].rotation).toBe(0);

    store.deleteSelectedPages();
    expect(store.pages().map((p) => p.id)).toEqual(['p2']);
    expect(store.selectedCount()).toBe(0);
  });

  it('commits annotation drag transactions as a single undo step', () => {
    store.pages.set([makePage('p1', 0)]);
    store.addAnnotation('p1', {
      id: 'a1',
      type: 'text',
      x: 0.1,
      y: 0.1,
      width: 0.3,
      height: 0.1,
      text: 'Demo',
      fontSize: 16,
      fontFamily: 'Helvetica',
      color: '#111827',
      bold: false,
    });

    const pastCountBeforeDrag = store.past().length;
    store.beginAnnotationTransaction();
    store.updateAnnotationLive('p1', 'a1', { x: 0.2, y: 0.2 });
    store.updateAnnotationLive('p1', 'a1', { x: 0.4, y: 0.5 });
    store.commitAnnotationTransaction();

    expect(store.past().length).toBe(pastCountBeforeDrag + 1);
    expect(store.pages()[0].annotations[0].x).toBe(0.4);

    store.undo();
    expect(store.pages()[0].annotations[0].x).toBe(0.1);
  });

  it('resets all workspace state on startOver after exporting', () => {
    store.pages.set([makePage('p1', 0), makePage('p2', 1)]);
    store.rotatePage('p1', 90);
    store.toggleSelectPage('p1');
    store.openEditor('p2');
    store.exportFileName.set('mi-archivo.pdf');
    store.hasExported.set(true);

    store.startOver();

    expect(store.pages()).toEqual([]);
    expect(store.past()).toEqual([]);
    expect(store.future()).toEqual([]);
    expect(store.selectedPageIds().size).toBe(0);
    expect(store.editingPageId()).toBeNull();
    expect(store.hasUnsavedChanges()).toBe(false);
    expect(store.hasExported()).toBe(false);
    expect(store.exportFileName()).toBe('documento-combinado.pdf');
    expect(store.toast()?.message).toContain('reiniciado');
  });
});
