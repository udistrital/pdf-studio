# Spec 05: Persistencia automática de borradores en IndexedDB

## 1. Objetivo
Evitar la pérdida de trabajo si el usuario recarga la pestaña o cierra el navegador por accidente, guardando el proyecto actual automáticamente en **IndexedDB** (100% local en el dispositivo).

## 2. Diseño de almacenamiento
Separar los binarios pesados de los metadatos ligeros para lograr guardados rápidos sin duplicar buffers:
- **Object Store `sources`**:
  - Clave: `sourceId`
  - Valor: `{ id: string; name: string; bytes: ArrayBuffer; pageCount: number; fileSize: number; updatedAt: number }`
- **Object Store `workspace`**:
  - Clave: `'active-draft'`
  - Valor: `{ pages: PageItem[]; exportFileName: string; savedSignatures: SavedSignature[]; updatedAt: number }`

## 3. Flujo de usuario y ciclo de vida
- **Autoguardado con debounce**:
  - Suscribirse mediante `effect()` a `pages()`, `savedSignatures()` y `exportFileName()` con un debounce de `1000 ms`.
  - Guardar solo las `SourcePdf` referenciadas por al menos un `PageItem` activo (recolección de basura de fuentes huérfanas).
- **Recuperación al iniciar (`App`)**:
  - Si existe un borrador en IndexedDB al abrir la app, mostrar un banner o modal no intrusivo: *"Tienes un borrador guardado de hace X minutos (N páginas). ¿Deseas restaurarlo o descartarlo?"*.
- **Limpieza explícita**:
  - `WorkspaceStore.startOver()` / `clearWorkspace()` debe vaciar también los Object Stores de IndexedDB para no restaurar un proyecto recién descartado tras exportar.

## 4. Manejo de cuota y errores
- Consultar `navigator.storage?.estimate()` antes de guardar archivos muy grandes.
- Si ocurre `QuotaExceededError`, mostrar una notificación informativa al usuario (*"Espacio local insuficiente para autoguardado; tus cambios siguen activos en memoria"*) sin interrumpir la edición.

## 5. Criterios de aceptación
- Recargar la página permite restaurar exactamente el orden de páginas, rotaciones, firmas guardadas y anotaciones.
- Pulsar **Iniciar de nuevo** limpia IndexedDB y al recargar la app muestra la pantalla de bienvenida vacía.
- Incluye pruebas unitarias con mock o adaptador IndexedDB verificando guardado, restauración y limpieza.
