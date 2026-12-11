# Especificaciones de Desarrollos Futuros — PDF Studio

Este directorio reúne las especificaciones técnicas y funcionales planificadas para evolucionar **PDF Studio** manteniendo su arquitectura 100% local en el navegador.

## Índice de especificaciones

| ID | Especificación | Prioridad sugerida | Estado |
| --- | --- | --- | --- |
| [01](01-herramientas-dibujo-y-censura.md) | Dibujo libre, resaltador, formas y recuadro de censura | Alta | Propuesta |
| [02](02-importar-imagenes-y-paginas-en-blanco.md) | Importar imágenes como páginas e insertar páginas en blanco | Alta | Propuesta |
| [03](03-dividir-y-extraer-pdfs.md) | Dividir PDF por rangos, bloques o archivos individuales (ZIP) | Media | Propuesta |
| [04](04-numeracion-y-marcas-de-agua.md) | Numeración automática de páginas y marcas de agua | Media | Propuesta |
| [05](05-persistencia-borradores-indexeddb.md) | Autoguardado y recuperación de borradores en IndexedDB | Media | Propuesta |
| [06](06-compresion-y-seguridad-pdf.md) | Compresión de tamaño y protección con contraseña | Baja / Investigación | Propuesta |

---

## Invariantes arquitectónicas obligatorias

Cualquier nueva funcionalidad debe respetar estas reglas del diseño actual:

1. **Procesamiento 100% local**: ningún archivo PDF, imagen o firma puede enviarse a servidores externos; workers y fuentes deben servirse localmente.
2. **Inmutabilidad de `SourcePdf.bytes`**: los bytes originales en `WorkspaceStore.sources` nunca se mutan ni se transfieren directamente. Al pasar datos a `pdfjs-dist`, usar siempre `bytes.slice()`.
3. **Coordenadas normalizadas visuales (`0..1`)**: las anotaciones en `PdfAnnotation` (`x`, `y`, `width`, `height`) se expresan relativas a la página **visualmente rotada** con origen arriba-izquierda; la conversión inversa al espacio PDF ocurre únicamente en `PdfExportService` mediante `mapVisualRectToPdf`.
4. **Historial atómico (Undo/Redo)**: las operaciones continuas (dibujo de trazos, arrastre, redimensionado) deben usar `beginAnnotationTransaction()`, `updateAnnotationLive()` y `commitAnnotationTransaction()` para registrar un único paso en `WorkspaceStore.past`.
5. **Validación mínima**: toda especificación implementada debe incluir pruebas unitarias en Vitest (`npm.cmd test -- --watch=false`) y compilación limpia (`npm.cmd run build`).
