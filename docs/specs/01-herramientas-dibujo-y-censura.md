# Spec 01: Herramientas de dibujo libre, resaltador, formas y censura

## 1. Objetivo
Ampliar el editor visual (`PageEditorComponent`) para soportar trazos a mano alzada, resaltado translúcido de texto/zonas, formas geométricas básicas y recuadros opacos de ocultamiento/censura.

## 2. Alcance funcional
- **Dibujo libre (Lápiz)** y **Resaltador**:
  - Trazo continuo sobre el lienzo con color, grosor y opacidad configurables (ej. resaltador con `opacity: 0.35` y mezcla visual clara).
- **Formas geométricas**:
  - Rectángulo (borde y relleno opcional), línea y flecha direccional.
- **Censura / Tachado opaco**:
  - Rectángulo sólido negro o blanco para ocultar datos sensibles.
  - **Nota crítica de seguridad**: debe ofrecer dos modos claramente diferenciados en la interfaz:
    1. *Ocultamiento visual rápido* (dibuja un rectángulo opaco encima; el texto subyacente sigue en el PDF si alguien inspecciona el archivo).
    2. *Censura irreversible (recomendado para datos sensibles)*: al exportar una página marcada con censura real, rasteriza esa página a imagen de alta resolución (ej. 200–300 DPI) con los rectángulos aplicados y la incrusta como imagen plana para eliminar definitivamente el texto subyacente.

## 3. Cambios en el modelo (`src/app/models/pdf.models.ts`)
Extender la unión `PdfAnnotation`:

- `DrawAnnotation`: `{ type: 'draw'; points: { x: number; y: number }[]; color: string; strokeWidth: number; opacity: number }` (coordenadas normalizadas `0..1` relativas al bounding box o a la página visual).
- `ShapeAnnotation`: `{ type: 'shape'; shape: 'rect' | 'line' | 'arrow'; strokeColor: string; fillColor?: string; strokeWidth: number; opacity: number }`.
- `RedactionAnnotation`: `{ type: 'redact'; fillColor: string; irreversible: boolean }`.

## 4. Renderizado en UI (`PageEditorComponent`)
- Renderizar `draw` y `shape` en una capa `<svg>` superpuesta al `<canvas>` con `viewBox="0 0 1000 1000"` (`preserveAspectRatio="none"` o cálculo proporcional en píxeles de `stageWidth`/`stageHeight`).
- Mantener selección, movimiento y eliminación (`Supr`) consistentes con texto e imágenes.
- Al activar la herramienta de lápiz/resaltador, deshabilitar temporalmente el drag de otros elementos hasta finalizar el trazo o cambiar a herramienta *Seleccionar*.

## 5. Exportación (`PdfExportService`)
- `draw`: convertir polilínea a comandos `drawLine` / `drawSvgPath` en `pdf-lib` usando `mapVisualRectToPdf` en cada vértice.
- `shape`: `drawRectangle` o segmentos para flechas con punta calculada.
- `redact`:
  - Si `irreversible === false`: `drawRectangle` con opacidad `1`.
  - Si `irreversible === true`: renderizar la página vía `PdfRenderService` a un canvas temporal, pintar los recuadros de censura sobre el canvas y crear una nueva página con `embedPng` en `outDoc`.

## 6. Criterios de aceptación
- Los trazos y formas se ven alineados tanto en `0°` como tras rotar la página a `90°`, `180°` y `270°`.
- Un trazo completo genera exactamente una entrada en la pila `Undo/Redo`.
- Una página exportada con censura irreversible no contiene texto seleccionable en la zona censurada ni en el flujo de contenido PDF.
