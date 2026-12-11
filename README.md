# PDF Studio

Aplicación web **100% local en el navegador** para combinar, organizar, firmar y editar documentos PDF sin subir archivos a ningún servidor externo.

## Características actuales

- **Privacidad total en el cliente**: el procesamiento, renderizado (`pdfjs-dist`) y generación del PDF final (`pdf-lib`) ocurren íntegramente en la memoria del navegador. El worker de PDF.js se sirve de forma local desde `/assets/pdfjs/pdf.worker.min.mjs`.
- **Mesa de trabajo unificada (cuadrícula de miniaturas)**:
  - Carga múltiple de PDFs mediante selector o arrastrar y soltar.
  - Reordenamiento drag-and-drop entre páginas (`@angular/cdk/drag-drop`).
  - Selección individual o masiva, rotación (`-90°` / `+90°`), duplicado y eliminación de páginas.
- **Editor visual por página**:
  - Visor de alta resolución con zoom, ajuste a pantalla y navegación entre páginas.
  - **Texto nuevo**: fuente (`Helvetica`, `Times Roman`, `Courier`), tamaño, negrita, color y edición en línea con doble clic.
  - **Firmas**: pad de dibujo a mano alzada (con recorte automático de márgenes transparentes) o carga de imagen, con reutilización durante la sesión.
  - **Imágenes**: inserción de PNG, JPG o WebP (convertido a PNG) manteniendo relación de aspecto.
  - Movimiento y redimensionamiento interactivo con bloqueo de proporción en imágenes/firmas.
- **Historial y seguridad de sesión**:
  - Deshacer / Rehacer (`Ctrl+Z` / `Ctrl+Y` o `Ctrl+Shift+Z`) hasta 50 pasos.
  - Confirmación al cerrar o recargar (`beforeunload`) cuando existen cambios sin exportar.
- **Exportación y reinicio**:
  - Descarga del documento completo o solo las páginas seleccionadas, con nombre personalizable.
  - Opción **Iniciar de nuevo** tras exportar (y en la barra superior) para limpiar el espacio de trabajo.
- **Interfaz**: tema claro y oscuro persistente en `localStorage`.

---

## Stack tecnológico

- **Framework**: Angular 21 (`@angular/core`, Standalone Components, Signals)
- **Estilos e iconos**: Tailwind CSS v4 + `lucide-angular`
- **Drag & Drop**: `@angular/cdk`
- **Motor PDF**: `pdfjs-dist` + `pdf-lib`
- **Pruebas**: Vitest + `jsdom` (`@angular/build:unit-test`)
- **Contenedores**: Docker multi-stage + Nginx 1.27 Alpine

## Estructura del proyecto

```text
pdf-studio/
├── Dockerfile                 # Multi-stage: base, dev, test, build, prod
├── docker-compose.yml         # Servicios para prod, dev (profile) y test (profile)
├── .env.example               # Variables de puertos APP_PORT y DEV_PORT
├── nginx/nginx.conf           # Configuración Nginx SPA + MIME .mjs + /health
├── docs/specs/                # Especificaciones técnicas para desarrollos futuros
└── src/app/
    ├── models/pdf.models.ts
    ├── services/
    │   ├── pdf-render.service.ts
    │   ├── pdf-export.service.ts
    │   └── workspace.store.ts
    └── components/
        ├── top-toolbar/
        ├── page-grid/
        ├── page-editor/
        ├── signature-modal/
        └── export-modal/
```

---

## Prerrequisitos

- **Local sin Docker**: Node.js `>= 22` (verificado con Node `v26.13.1` y npm `11.20.0`).
- **Con Docker**: Docker Engine y Docker Compose v2+.

> **Nota para Windows PowerShell**: si la política de ejecución bloquea los scripts `.ps1` de npm/npx, utiliza `npm.cmd` y `npx.cmd`. Si tu red corporativa o proxy usa certificados locales al instalar dependencias, define `$env:NODE_OPTIONS="--use-system-ca"` antes de ejecutar `npm.cmd install`.

---

## Entorno de Desarrollo

### Opción A: Ejecución local

```powershell
# Instalar dependencias (solo la primera vez)
npm.cmd install

# Iniciar servidor de desarrollo con recarga en vivo
npm.cmd start
```

Disponible en `http://localhost:4200`.

### Opción B: Con Docker Compose (perfil `dev`)

```powershell
docker compose --profile dev up --build
```

Monta el código fuente como volumen con polling activo (`CHOKIDAR_USEPOLLING=true`) y expone el servidor en `http://localhost:4200` (configurable mediante `DEV_PORT` en `.env`).

Para detenerlo:

```powershell
docker compose --profile dev down
```

---

## Entorno de Pruebas

### Opción A: Ejecución local

```powershell
# Ejecución única (modo CI)
npm.cmd test -- --watch=false

# Modo watch interactivo durante el desarrollo
npm.cmd test
```

Suites actuales:
- `src/app/services/pdf-export.service.spec.ts`: transformación de coordenadas en 4 rotaciones (`0°`, `90°`, `180°`, `270°`) y generación/combinación real de PDFs con texto e imagen.
- `src/app/services/workspace.store.spec.ts`: reordenamiento, rotación, duplicado, eliminación, selección múltiple, transacciones de anotaciones, Deshacer/Rehacer y `startOver()`.
- `src/app/components/export-modal/export-modal.component.spec.ts`: vista post-exportación y flujo de reinicio (**Iniciar de nuevo**).
- `src/app/app.spec.ts`: montaje principal de la aplicación.

### Opción B: Con Docker Compose (perfil `test`)

```powershell
docker compose --profile test run --rm --build pdf-studio-test
```

Ejecuta `npm test -- --watch=false` dentro del contenedor aislado y elimina el contenedor al finalizar.

---

## Entorno de Producción

### Opción A: Compilación estática local

```powershell
npm.cmd run build
```

Genera los artefactos optimizados en `dist/pdf-studio/browser/` (incluyendo `assets/pdfjs/pdf.worker.min.mjs`). Puedes servir esa carpeta con cualquier servidor web estático que sirva archivos `.mjs` con el tipo MIME `application/javascript`.

### Opción B: Despliegue con Docker Compose + Nginx

```powershell
# Opcional: copiar variables de entorno
copy .env.example .env

# Construir y levantar en segundo plano
docker compose up -d --build pdf-studio
```

Detalles de producción:
- Expone la aplicación en `http://localhost:8080` (configurable vía `APP_PORT`).
- Incluye endpoint de salud en `http://localhost:8080/health` (`200 ok`) y `HEALTHCHECK` automático en el contenedor.
- `nginx/nginx.conf` configura `application/javascript` explícitamente para `.mjs` (necesario para `pdf.worker.min.mjs`), compresión `gzip`, caché inmutable para assets con hash y fallback SPA hacia `index.html`.
- Para ver logs o detener el contenedor:

```powershell
docker compose logs -f pdf-studio
docker compose down
```

---

## Especificaciones para desarrollos futuros

La hoja de ruta y especificaciones detalladas para próximas funcionalidades se encuentran en [docs/specs/README.md](docs/specs/README.md).
