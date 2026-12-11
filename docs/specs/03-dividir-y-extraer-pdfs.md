# Spec 03: Dividir y extraer PDFs

## 1. Objetivo
Añadir capacidades dedicadas para dividir un documento grande en múltiples archivos PDF sin salir del navegador.

## 2. Modos de división
1. **Por rangos personalizados**: el usuario escribe expresiones tipo `1-3, 4, 5-8` y cada grupo genera un PDF independiente (o se combina en un nuevo PDF extraído).
2. **Cada N páginas**: dividir automáticamente en bloques fijos (ej. cada 2 páginas).
3. **Todas las páginas por separado**: generar 1 PDF por cada página actual.

## 3. Empaquetado y descarga
- Si el resultado es **1 solo archivo PDF**: descarga directa mediante `PdfExportService.downloadPdf`.
- Si el resultado son **2 o más archivos PDF**: empaquetar en un `.zip` en memoria en el navegador (dependencia sugerida: `jszip` o implementación ligera sin compresión store-ZIP) y descargar `documentos-divididos.zip`.

## 4. Componentes y servicios
- **Parser de rangos** (función pura en `src/app/services/page-range.util.ts`):
  - Validar sintaxis (`1-3, 5`), límites (`1..totalPages`), rangos invertidos (`5-2` -> error claro en español) y duplicados.
- **UI**: nuevo modal `SplitModalComponent` accesible desde `TopToolbarComponent` cuando `totalPages > 0`.
  - Vista previa de cuántos archivos resultarán y qué páginas contendrá cada uno antes de descargar.

## 5. Criterios de aceptación
- El parser de rangos cuenta con pruebas unitarias exhaustivas (rangos válidos, espacios, solapamientos, errores de sintaxis).
- Los PDFs divididos conservan rotaciones y anotaciones aplicadas en el espacio de trabajo.
- Al exportar múltiples archivos en ZIP, ningún archivo se envía fuera del navegador.
