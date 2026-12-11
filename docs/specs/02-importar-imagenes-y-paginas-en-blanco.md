# Spec 02: Importar imágenes como páginas e insertar páginas en blanco

## 1. Objetivo
Permitir que el usuario cree documentos mixtos añadiendo imágenes (`JPG`, `PNG`, `WebP`) directamente como páginas completas en la cuadrícula, así como insertar páginas en blanco para notas, portadas o separadores.

## 2. Alcance funcional
- **Importar imágenes como páginas**:
  - Aceptar imágenes en el selector principal y en el dropzone global (`image/png`, `image/jpeg`, `image/webp`).
  - Opciones de ajuste al crear la página:
    - *Ajustar imagen al tamaño A4* (centrada con margen) o *Tamaño original proporcional de la imagen*.
- **Insertar página en blanco**:
  - Botón en la cuadrícula (`PageGridComponent`) o menú contextual de cada tarjeta para insertar una página en blanco después de la página actual o al final.
  - Selector de formato: `A4 Vertical (595×842 pt)`, `A4 Horizontal`, `Carta / Letter (612×792 pt)` o `Igual a la página anterior`.

## 3. Cambios propuestos en arquitectura
- Extender `PageItem` en `src/app/models/pdf.models.ts` con un discriminador o tipo de origen:
  - `kind: 'pdf' | 'blank' | 'image-page'`
  - Para `'blank'`: no requiere `SourcePdf`; `baseWidthPt` y `baseHeightPt` definen el tamaño.
  - Para `'image-page'`: almacena `imageDataUrl` (normalizada a PNG/JPG) y dimensiones objetivo en puntos PDF.
- **`PdfRenderService`**:
  - `renderThumbnail` y `renderPageToCanvas` deben manejar `'blank'` (lienzo blanco limpio) e `'image-page'` (dibujar la imagen centrada/ajustada respetando `rotation`) sin consultar `pdfjsLib.getDocument`.
- **`PdfExportService`**:
  - Para `'blank'`: `outDoc.addPage([pageItem.baseWidthPt, pageItem.baseHeightPt])`, aplicar `rotation` y dibujar sus `annotations`.
  - Para `'image-page'`: crear página con `outDoc.addPage(...)`, incrustar la imagen base y luego aplicar las anotaciones visuales encima.

## 4. Criterios de aceptación
- Arrastrar mezcla de archivos `.pdf` y `.png`/`.jpg` a la ventana añade todas las páginas en orden.
- Una página en blanco puede abrirse en `PageEditorComponent`, recibir texto/firmas/imágenes, rotarse y exportarse correctamente.
- Todas las operaciones soportan `Deshacer` y `Rehacer`.
