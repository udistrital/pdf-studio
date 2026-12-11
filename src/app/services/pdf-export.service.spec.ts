import { PDFDocument, degrees } from 'pdf-lib';
import { PageItem, SourcePdf } from '../models/pdf.models';
import { PdfExportService, mapVisualRectToPdf } from './pdf-export.service';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('PdfExportService', () => {
  it('maps visual coordinates accurately across all 4 rotations', () => {
    const box = { x: 10, y: 20, width: 600, height: 800 };

    expect(mapVisualRectToPdf(0, box, 50, 100)).toEqual({
      x: 60,
      y: 120,
      rotateDeg: 0,
    });

    expect(mapVisualRectToPdf(90, box, 50, 100)).toEqual({
      x: 510,
      y: 70,
      rotateDeg: 90,
    });

    expect(mapVisualRectToPdf(180, box, 50, 100)).toEqual({
      x: 560,
      y: 720,
      rotateDeg: 180,
    });

    expect(mapVisualRectToPdf(270, box, 50, 100)).toEqual({
      x: 110,
      y: 770,
      rotateDeg: 270,
    });
  });

  it('combines pages from multiple PDFs, applies rotations, and embeds text + signature annotations', async () => {
    const docA = await PDFDocument.create();
    docA.addPage([400, 600]);
    docA.addPage([400, 600]);
    const bytesA = await docA.save();

    const docB = await PDFDocument.create();
    const pB = docB.addPage([500, 700]);
    pB.setRotation(degrees(90));
    const bytesB = await docB.save();

    const sources = new Map<string, SourcePdf>([
      ['srcA', { id: 'srcA', name: 'a.pdf', bytes: bytesA, pageCount: 2, fileSize: bytesA.byteLength }],
      ['srcB', { id: 'srcB', name: 'b.pdf', bytes: bytesB, pageCount: 1, fileSize: bytesB.byteLength }],
    ]);

    const pages: PageItem[] = [
      {
        id: 'pg1',
        sourceId: 'srcA',
        sourcePageIndex: 1,
        sourceFileName: 'a.pdf',
        rotation: 90,
        baseWidthPt: 400,
        baseHeightPt: 600,
        annotations: [
          {
            id: 't1',
            type: 'text',
            x: 0.1,
            y: 0.1,
            width: 0.5,
            height: 0.1,
            text: 'Hola PDF Studio\nSegunda línea',
            fontSize: 16,
            fontFamily: 'Helvetica',
            color: '#2563eb',
            bold: true,
          },
          {
            id: 's1',
            type: 'signature',
            x: 0.5,
            y: 0.7,
            width: 0.25,
            height: 0.1,
            dataUrl: TINY_PNG_DATA_URL,
            aspectRatio: 1,
            label: 'Firma test',
          },
        ],
      },
      {
        id: 'pg2',
        sourceId: 'srcB',
        sourcePageIndex: 0,
        sourceFileName: 'b.pdf',
        rotation: 180,
        baseWidthPt: 700,
        baseHeightPt: 500,
        annotations: [],
      },
      {
        id: 'pg3',
        sourceId: 'srcA',
        sourcePageIndex: 0,
        sourceFileName: 'a.pdf',
        rotation: 0,
        baseWidthPt: 400,
        baseHeightPt: 600,
        annotations: [],
      },
    ];

    const service = new PdfExportService();
    const exportedBytes = await service.exportPages(pages, sources);

    const outDoc = await PDFDocument.load(exportedBytes);
    expect(outDoc.getPageCount()).toBe(3);
    expect(outDoc.getPage(0).getRotation().angle).toBe(90);
    expect(outDoc.getPage(1).getRotation().angle).toBe(270);
    expect(outDoc.getPage(2).getRotation().angle).toBe(0);
  });
});
