# Spec 06: Compresión de tamaño y seguridad PDF (contraseña)

## 1. Objetivo
Ofrecer opciones de optimización de peso del archivo resultante y protección mediante contraseña, evaluando las restricciones técnicas de ejecutar todo 100% en el navegador.

## 2. Compresión de tamaño en el navegador
`pdf-lib` por sí solo no recomprime flujos de imágenes existentes dentro de un PDF arbitrario. Para lograr una reducción real de tamaño en cliente existen dos estrategias combinables:
1. **Limpieza estructural (`useObjectStreams: true`)**: activar `outDoc.save({ useObjectStreams: true })` y eliminar objetos no referenciados al copiar páginas.
2. **Recompresión controlada por calidad (niveles: *Baja / Media / Alta compresión*)**:
   - Renderizar cada página mediante `PdfRenderService` a un canvas temporal con escala controlada (ej. 110–150 DPI) y exportarla como JPEG con calidad `0.65`–`0.85` dentro de un nuevo PDF.
   - **Advertencia obligatoria en UI**: informar claramente al usuario que la compresión fuerte convierte páginas vectoriales en imágenes (el texto deja de ser seleccionable).

## 3. Protección con contraseña (cifrado PDF)
- **Limitación actual**: `pdf-lib@1.17.1` no implementa cifrado estándar AES/RC4 al guardar (`save()`).
- **Opciones técnicas a evaluar antes de implementar**:
  - Integrar un módulo WebAssembly local compilado de `qpdf` (`@neslinesli93/qpdf-wasm` o build propio servido en `/assets/wasm/`).
  - Alternativamente, usar un fork/librería JS pura de cifrado PDF verificada bajo auditoría de tamaño de bundle.
- **Requisitos si se adopta WASM**:
  - El binario `.wasm` debe empaquetarse como asset local en `angular.json` (nunca desde CDN) y copiarse en la imagen Nginx con tipo MIME `application/wasm` (ya contemplado en `nginx/nginx.conf`).
  - Permitir definir contraseña de apertura (*User Password*) y opcionalmente permisos de impresión/copia (*Owner Password*).

## 4. Criterios de aceptación
- El modal de exportación (`ExportModalComponent`) muestra el tamaño estimado o real generado y permite descargar el resultado.
- Si se usa compresión destructiva (rasterización), existe confirmación explícita visible antes de exportar.
- Ninguna operación de compresión o cifrado realiza peticiones de red externas.
