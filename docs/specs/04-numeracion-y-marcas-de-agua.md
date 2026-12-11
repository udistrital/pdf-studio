# Spec 04: Numeración de páginas y marcas de agua

## 1. Objetivo
Permitir aplicar configuraciones globales de **numeración automática de páginas** y **marcas de agua** (texto o imagen) al documento final sin tener que editar página por página manualmente.

## 2. Alcance funcional
- **Numeración de páginas**:
  - Activar/desactivar globalmente desde un panel o dentro del flujo previo a exportar.
  - Posiciones: superior izquierda/centro/derecha, inferior izquierda/centro/derecha.
  - Plantillas de formato: `1`, `1 / 10`, `Página 1`, `Página 1 de 10`.
  - Opciones: número inicial (`1` por defecto), saltar la primera página (portada), tamaño de fuente, color y margen en puntos.
- **Marca de agua**:
  - Tipo: texto (ej. `CONFIDENCIAL`, `BORRADOR`) o imagen (logo PNG).
  - Propiedades: opacidad (`0.1`–`0.9`), rotación (`-45°`, `0°`, `45°`), escala y disposición (*centrada* o *mosaico repetido*).

## 3. Modelo en `WorkspaceStore`
Agregar señales globales (también incluidas en las instantáneas o como estado de documento):
- `pageNumbering = signal<PageNumberingConfig | null>(null)`
- `watermark = signal<WatermarkConfig | null>(null)`

## 4. Renderizado y exportación
- **Previsualización**:
  - Mostrar una vista previa ligera de la marca de agua y el número de página dentro de `PageEditorComponent` (capa no interactiva debajo o encima de las anotaciones) para evitar sorpresas al exportar.
- **Exportación (`PdfExportService`)**:
  - Pasar `GlobalOverlaysConfig` opcional a `exportPages(...)`.
  - Dibujar la marca de agua y la numeración respetando `finalRot` y `mapVisualRectToPdf`, usando la opción `opacity` nativa de `pdf-lib` (`drawText` / `drawImage`).

## 5. Criterios de aceptación
- La numeración sigue el orden visual final en la cuadrícula tras reordenar o eliminar páginas.
- Al activar *Saltar primera página*, la página 1 no muestra número y la página 2 muestra el número configurado (o `2` según preferencia explícita en UI).
- Pruebas unitarias en `pdf-export.service.spec.ts` verificando exportación con numeración y marca de agua en páginas rotadas.
