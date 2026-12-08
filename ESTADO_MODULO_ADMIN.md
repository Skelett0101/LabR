# ✅ Estado del Módulo Administrador (completado)

Documento de seguimiento del **Módulo Administrador** (`ROLE_ADMIN`) de LabControl.
Resume qué se implementó, qué falta y las decisiones de diseño ya tomadas para retomar el trabajo sin perder contexto.

> Última actualización: 2026-12-07 — módulo cerrado; resultado final documentado en `MODULO_ADMIN.md`.

---

## 1. Resumen

El módulo se está construyendo sobre la misma arquitectura MVC que los módulos Alumno, Docente y Encargado:

- **Modelos** (consultas y transacciones con `mysql2/promise`).
- **Controladores** (validaciones + respuestas HTTP en español).
- **Rutas** (`/api/admin/*` protegidas con `verificarToken` + `verificarRoles('ROLE_ADMIN')`).
- **Vista** `backend/src/views/admin.html` servida en `/admin` (pruebas manuales, igual que `/alumno`, `/docente`, `/encargado`).
- **Pruebas de integración** `backend/scripts/testModuloAdmin.js` (`npm run test:admin`).
- **Documentación** `MODULO_ADMIN.md` (documento final del módulo).

Alcance funcional (según `matriz_actores.md`): CRUD de usuarios y roles, CRUD de equipos/categorías, reparación y baja de equipos dañados, y reportes globales.

---

## 2. Lo que ya está hecho ✅

| Archivo | Cambio realizado | Verificado |
|---------|------------------|------------|
| `database/schema.sql` | Columna `activo TINYINT(1) NOT NULL DEFAULT 1` en `usuarios` (baja lógica) | ✅ |
| `backend/scripts/initDb.js` | Migración idempotente `usuarios.activo` (`agregarColumnaSiFalta`) | ✅ `node --check` |
| `backend/src/models/UsuarioModel.js` | `ROLES`, `findByEmailExcepto`, `listar({rol, buscar, activo})`, `create` con `activo`, `actualizar`, `actualizarPassword`, `actualizarEstado`, `eliminar`, `contarDependencias`, `contarAdminsActivos` | ✅ `node --check` |
| `backend/src/models/EquipoModel.js` | `ESTADOS_ADMINISTRABLES`, `listarInventario({estado, categoriaId, buscar})`, `existeCodigo`, `crear`, `actualizar`, `actualizarEstado`, `estaSolicitado`, `contarHistorial`, `eliminar` + CRUD de categorías (`categoriaPorId`, `existeCategoria`, `crearCategoria`, `actualizarCategoria`, `contarEquiposDeCategoria`, `eliminarCategoria`) | ✅ `node --check` |
| `backend/src/models/VentanillaModel.js` | `buscarPrestatarios` filtra `activo = 1` (no prestar a usuarios dados de baja) | ✅ `node --check` |
| `backend/src/controllers/authController.js` | Login responde **403** `"Usuario inactivo…"` cuando `usuarios.activo = 0` | ✅ `node --check` |

> ⚠️ La migración de `usuarios.activo` debe aplicarse con `npm run db:init` antes de probar. Mientras no se aplique, `VentanillaModel.buscarPrestatarios` y `UsuarioModel.findById` fallarán porque consultan esa columna.

---

## 3. Tareas de implementación (completadas ✅)

> Todas las tareas se implementaron y se validaron con `npm run test:admin` (**51 pruebas aprobadas**).
> El resultado final (endpoints, reglas de negocio y vista) está documentado en `MODULO_ADMIN.md`.

| # | Tarea | Archivos |
|---|-------|----------|
| 1 | Modelo de reportes globales | `backend/src/models/ReporteModel.js` (nuevo) |
| 2 | Controlador de usuarios | `backend/src/controllers/adminUsuariosController.js` (nuevo) |
| 3 | Controlador de inventario y categorías | `backend/src/controllers/adminInventarioController.js` (nuevo) |
| 4 | Controlador de reportes | `backend/src/controllers/reporteController.js` (nuevo) |
| 5 | Rutas del módulo | `backend/src/routes/adminRoutes.js` (nuevo) |
| 6 | Montar rutas y vista | `backend/src/app.js` → `app.use('/api/admin', adminRoutes)` y `GET /admin` |
| 7 | Panel visual | `backend/src/views/admin.html` (nuevo, estilo de `encargado.html`) |
| 8 | Enlace desde el login | `backend/src/views/login.html` → “Entrar al panel de Administrador →” |
| 9 | Pruebas de integración | `backend/scripts/testModuloAdmin.js` + script `test:admin` en `backend/package.json` |
| 10 | Documentación final | `MODULO_ADMIN.md` (nuevo) + fila “Administrador” en tablas de estado de los otros módulos |
| 11 | Regresión | `npm run test:alumno`, `test:docente`, `test:encargado` sobre la base migrada |

---

## 4. Contrato de endpoints planeado

Todos bajo `/api/admin`, con `verificarToken` + `verificarRoles('ROLE_ADMIN')` (sin token → `401`, otro rol → `403`).

### Usuarios

| Método | Ruta | Descripción | Estados previstos |
|--------|------|-------------|-------------------|
| GET | `/usuarios?rol=&buscar=&activo=` | Listado con filtros y total de solicitudes | 200 |
| GET | `/usuarios/:id` | Detalle de un usuario | 200 / 404 |
| POST | `/usuarios` | Alta (`nombre`, `email`, `password`, `rol`, `activo`) | 201 / 400 / 409 |
| PUT | `/usuarios/:id` | Edición de `nombre`, `email`, `rol` | 200 / 400 / 404 / 409 |
| PATCH | `/usuarios/:id/password` | Cambio de contraseña (hash bcrypt) | 200 / 400 / 404 |
| PATCH | `/usuarios/:id/estado` | Alta/baja lógica (`{ activo: true/false }`) | 200 / 400 / 404 / 409 |
| DELETE | `/usuarios/:id` | Baja física solo sin historial | 200 / 404 / 409 |

### Inventario

| Método | Ruta | Descripción | Estados previstos |
|--------|------|-------------|-------------------|
| GET | `/equipos?estado=&categoria=&buscar=` | Inventario completo con `solicitado` y `total_prestamos` | 200 |
| POST | `/equipos` | Alta de equipo | 201 / 400 / 409 |
| PUT | `/equipos/:id` | Edición completa | 200 / 400 / 404 / 409 |
| PATCH | `/equipos/:id/estado` | Reparar / baja (`Disponible`, `Dañado`, `Mantenimiento`, `Extraviado`) | 200 / 400 / 404 / 409 |
| DELETE | `/equipos/:id` | Baja física solo sin historial de préstamos | 200 / 404 / 409 |
| GET | `/categorias` | Listado con número de equipos | 200 |
| POST | `/categorias` | Alta de categoría | 201 / 400 / 409 |
| PUT | `/categorias/:id` | Edición | 200 / 400 / 404 / 409 |
| DELETE | `/categorias/:id` | Baja solo si no tiene equipos | 200 / 404 / 409 |

### Reportes

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/reportes/resumen` | Totales de usuarios (por rol/activos), equipos (por estado), solicitudes (por estado/tipo) y ventanilla (entregas, devoluciones, incidencias) |
| GET | `/reportes/equipos?limite=10` | Equipos más prestados con total de préstamos |
| GET | `/reportes/danos?limite=10` | Devoluciones con incidencia (`estado_devolucion <> 'Buen estado'`) |
| GET | `/reportes/usuarios?limite=10` | Ranking de prestatarios (solicitudes, entregadas, con incidencia) |

`limite` se valida entre **1 y 100** (fuera de rango → `400`), igual que la ventanilla valida 1–200.

---

## 5. Decisiones de diseño (ya tomadas)

1. **Baja lógica de usuarios:** el administrador “elimina” con `PATCH /usuarios/:id/estado` (`activo = 0`); el login bloquea con `403`. El `DELETE` físico solo se permite si el usuario no tiene solicitudes ni movimientos (protege la trazabilidad).
2. **Protección del último administrador:** no se puede desactivar, borrar ni cambiar de rol al último `ROLE_ADMIN` activo (`409`).
3. **Sin auto-bloqueo:** un administrador no puede desactivarse ni eliminarse a sí mismo (`400`).
4. **Equipos prestados:** `estado = 'Prestado'` solo lo fija la ventanilla; el administrador no puede forzarlo (`400`).
5. **Reparación:** `PATCH /equipos/:id/estado` permite `Dañado`/`Mantenimiento` → `Disponible` (flujo de taller), pero responde `409` si el equipo está en una solicitud activa.
6. **Bajas de inventario:** `DELETE` físico solo si el equipo nunca participó en una solicitud; en caso contrario se devuelve `409` sugiriendo `Extraviado` (baja lógica vía estado).
7. **Categorías:** no se elimina una categoría con equipos asignados (`409`); el FK ya es `ON DELETE SET NULL`, pero se prefiere impedir la baja para no dejar equipos huérfanos.
8. **Contraseñas:** siempre se guardan con `bcryptjs` (mínimo 8 caracteres); nunca se devuelve el hash en las respuestas.
9. **Reportes de incidencias:** se alimentan de `movimientos_ventanilla` (`estado_devolucion`, `danos_reportados`, `equipos_afectados`), no de la tabla de equipos.
10. **Roles válidos:** `ROLE_STUDENT`, `ROLE_TEACHER`, `ROLE_LAB_ASSISTANT`, `ROLE_ADMIN` (`UsuarioModel.ROLES`).

---

## 6. Cómo retomar

```powershell
cd backend
npm install                 # si es una máquina nueva
npm run db:init             # aplica la migración usuarios.activo
npm start                   # servidor en http://localhost:5000
```

Después, continuar con la tabla del punto 3 en orden: `ReporteModel` → controladores → rutas → `app.js` → vista `admin.html` → pruebas → documentación.

---

## 7. Pendientes conocidos fuera del módulo

- `npm run test:docente` pasa **38/38** sobre una base recién sembrada (`npm run db:init`). Si en una base con datos quedan solicitudes demo en `Autorizada` consumiendo inventario, el script lo reporta con el detalle; solución documentada: `UPDATE solicitudes_prestamo SET estado_solicitud = 'Cancelada' WHERE id IN (4, 9);`.
- Prueba manual en navegador de `/encargado` (y luego `/admin`) pendiente.
- El frontend React (`FE-01`/`FE-02` del `PLAN_DESARROLLO.md`) sigue pendiente; las vistas HTML son paneles de prueba.
