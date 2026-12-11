import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Output,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Check, Eraser, LucideAngularModule, PenTool, Trash2, Upload, X } from 'lucide-angular';
import { SavedSignature } from '../../models/pdf.models';
import { WorkspaceStore } from '../../services/workspace.store';

export interface SignatureResult {
  dataUrl: string;
  aspectRatio: number;
  label: string;
}

@Component({
  selector: 'app-signature-modal',
  standalone: true,
  imports: [FormsModule, LucideAngularModule],
  templateUrl: './signature-modal.component.html',
})
export class SignatureModalComponent implements AfterViewInit {
  readonly store = inject(WorkspaceStore);

  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly inserted = new EventEmitter<SignatureResult>();

  @ViewChild('drawCanvas') drawCanvasRef?: ElementRef<HTMLCanvasElement>;

  readonly icons = { X, PenTool, Upload, Eraser, Trash2, Check };

  readonly activeTab = signal<'draw' | 'upload'>('draw');
  readonly inkColor = signal<string>('#0f172a');
  readonly strokeWidth = signal<number>(3);
  readonly saveForSession = signal<boolean>(true);
  readonly hasDrawnStrokes = signal<boolean>(false);
  readonly uploadedPreview = signal<{ dataUrl: string; aspectRatio: number; name: string } | null>(
    null
  );

  readonly inkColors = [
    { label: 'Negro', value: '#0f172a' },
    { label: 'Azul', value: '#1d4ed8' },
    { label: 'Rojo', value: '#b91c1c' },
  ];

  private isDrawing = false;
  private lastPoint: { x: number; y: number } | null = null;

  ngAfterViewInit(): void {
    this.initCanvas();
  }

  switchTab(tab: 'draw' | 'upload'): void {
    this.activeTab.set(tab);
    if (tab === 'draw') {
      setTimeout(() => this.initCanvas(), 0);
    }
  }

  private initCanvas(): void {
    const canvas = this.drawCanvasRef?.nativeElement;
    if (!canvas) return;
    if (canvas.width !== 560 || canvas.height !== 200) {
      canvas.width = 560;
      canvas.height = 200;
    }
  }

  onPointerDown(event: PointerEvent): void {
    const canvas = this.drawCanvasRef?.nativeElement;
    if (!canvas) return;
    canvas.setPointerCapture(event.pointerId);
    this.isDrawing = true;
    const pt = this.getCanvasPoint(canvas, event);
    this.lastPoint = pt;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = this.inkColor();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, this.strokeWidth() / 2, 0, Math.PI * 2);
    ctx.fill();
    this.hasDrawnStrokes.set(true);
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.isDrawing || !this.lastPoint) return;
    const canvas = this.drawCanvasRef?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = this.getCanvasPoint(canvas, event);
    ctx.strokeStyle = this.inkColor();
    ctx.lineWidth = this.strokeWidth();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(this.lastPoint.x, this.lastPoint.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    this.lastPoint = pt;
    this.hasDrawnStrokes.set(true);
  }

  onPointerUp(event: PointerEvent): void {
    const canvas = this.drawCanvasRef?.nativeElement;
    if (canvas && canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    this.isDrawing = false;
    this.lastPoint = null;
  }

  clearCanvas(): void {
    const canvas = this.drawCanvasRef?.nativeElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    this.hasDrawnStrokes.set(false);
  }

  onUploadSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 300;
        const h = img.naturalHeight || 120;
        this.uploadedPreview.set({
          dataUrl,
          aspectRatio: w / h,
          name: file.name,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    input.value = '';
  }

  useSavedSignature(sig: SavedSignature): void {
    this.inserted.emit({
      dataUrl: sig.dataUrl,
      aspectRatio: sig.aspectRatio,
      label: sig.name,
    });
  }

  insertCurrentSignature(): void {
    if (this.activeTab() === 'draw') {
      const cropped = this.cropDrawnCanvas();
      if (!cropped) return;

      const label = `Firma ${this.store.savedSignatures().length + 1}`;
      if (this.saveForSession()) {
        this.store.addSavedSignature({
          id: this.store.createId('sig'),
          name: label,
          dataUrl: cropped.dataUrl,
          aspectRatio: cropped.aspectRatio,
        });
      }
      this.inserted.emit({ ...cropped, label });
      return;
    }

    const uploaded = this.uploadedPreview();
    if (!uploaded) return;

    const label = uploaded.name || `Firma ${this.store.savedSignatures().length + 1}`;
    if (this.saveForSession()) {
      this.store.addSavedSignature({
        id: this.store.createId('sig'),
        name: label,
        dataUrl: uploaded.dataUrl,
        aspectRatio: uploaded.aspectRatio,
      });
    }
    this.inserted.emit({
      dataUrl: uploaded.dataUrl,
      aspectRatio: uploaded.aspectRatio,
      label,
    });
  }

  canInsert(): boolean {
    return this.activeTab() === 'draw' ? this.hasDrawnStrokes() : this.uploadedPreview() !== null;
  }

  private getCanvasPoint(canvas: HTMLCanvasElement, event: PointerEvent): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  private cropDrawnCanvas(): { dataUrl: string; aspectRatio: number } | null {
    const canvas = this.drawCanvasRef?.nativeElement;
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const { width, height } = canvas;
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const alpha = data[(y * width + x) * 4 + 3];
        if (alpha > 0) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      return null;
    }

    const pad = 10;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
    const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);

    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    const outCtx = out.getContext('2d');
    if (!outCtx) return null;

    outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return {
      dataUrl: out.toDataURL('image/png'),
      aspectRatio: sw / sh,
    };
  }
}
