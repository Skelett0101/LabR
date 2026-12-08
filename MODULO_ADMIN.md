# Módulo de Administrador - LabControl

Implementación del **módulo de Administrador** (`ROLE_ADMIN`) según `matriz_actores.md`:
gestión de **usuarios y roles**, **inventario y categorías** de equipos (incluida la reparación/baja de
equipos dañados) y **reportes globales** del sistema.

> Se construyó como porción vertical completa (base de datos → modelo → controlador → rutas → vista),
> reutilizando la infraestructura de los módulos Alumno, Docente y Encargado para que el futuro frontend
> React consuma los mismos endpoints.

---

## 1. Archivos creados / modificados

| Archivo | Tipo | Descripción |
| :--- | :--- | :--- |
| `backend/src/models/ReporteModel.js` | Nuevo | Indicadores globales: resumen, equipos más prestados, daños recientes y ranking de prestatarios. |
| `backend/src/controllers/adminUsuariosController.js` | Nuevo | CRUD de usuarios, cambio de contraseña, baja lógica y baja física; protege al último administrador. |
| `backend/src/controllers/adminInventarioController.js` | Nuevo | CRUD de equipos y categorías, cambio de estado (reparar/baja) y protección de historial. |
| `backend/src/controllers/reporteController.js` | Nuevo | Endpoints de reportes con validación de `limite` (1–100). |
| `backend/src/routes/adminRoutes.js` | Nuevo | Rutas `/api/admin/*` protegidas con JWT y `verificarRoles('ROLE_ADMIN')`. |
| `backend/src/views/admin.html` | Nuevo | Panel web del administrador (usuarios, inventario, categorías y reportes). |
| `backend/scripts/testModuloAdmin.js` | Nuevo | 51 pruebas de integración del módulo (`npm run test:admin`). |
| `backend/src/app.js` | Modificado | Monta `/api/admin` y sirve la vista `/admin`. |
| `backend/src/views/login.html` | Modificado | Muestra el enlace **“Entrar al panel de Administrador”** cuando el rol es `ROLE_ADMIN`. |
| `backend/package.json` | Modificado | Nuevo script `test:admin`. |
| `backend/src/config/db.js` | Modificado | `allowPublicKeyRetrieval: true` para conectar a MySQL 8 (`caching_sha2_password`) sobre TCP sin TLS. |
| `backend/src/models/UsuarioModel.js` | Reutilizado | Ya incluía `ROLES`, `listar`, `create`, `actualizar`, `actualizarPassword`, `actualizarEstado`, `eliminar`, `contarDependencias`, `contarAdminsActivos`. |
| `backend/src/models/EquipoModel.js` | Reutilizado | Ya incluía `ESTADOS_ADMINISTRABLES`, `listarInventario`, `existeCodigo`, `crear`, `actualizar`, `actualizarEstado`, `estaSolicitado`, `contarHistorial`, `eliminar` y el CRUD de categorías. |
| `database/schema.sql` · `backend/scripts/initDb.js` | Reutilizado | Columna `usuarios.activo` y su migración idempotente ya existían. |

---

## 2. Endpoints de la API

Todas las rutas cuelgan de `/api/admin` y exigen **JWT válido** y rol `ROLE_ADMIN`
(`401` sin token, `403` con otro rol).

### Usuarios

| Método | Ruta | Descripción | Estados |
| :--- | :--- | :--- | :--- |
| GET | `/usuarios?rol=&buscar=&activo=` | Listado con filtros y total de solicitudes por usuario. | 200 / 400 |
| GET | `/usuarios/:id` | Detalle de un usuario (sin contraseña). | 200 / 400 / 404 |
| POST | `/usuarios` | Alta (`nombre`, `email`, `password`, `rol`). | 201 / 400 / 409 |
| PUT | `/usuarios/:id` | Edición de `nombre`, `email`, `rol`. | 200 / 400 / 404 / 409 |
| PATCH | `/usuarios/:id/password` | Cambio de contraseña (bcrypt, mínimo 8). | 200 / 400 / 404 |
| PATCH | `/usuarios/:id/estado` | Alta/baja lógica (`{ activo: true/false }`). | 200 / 400 / 404 / 409 |
| DELETE | `/usuarios/:id` | Baja física solo si no tiene historial. | 200 / 400 / 404 / 409 |

### Inventario y categorías

| Método | Ruta | Descripción | Estados |
| :--- | :--- | :--- | :--- |
| GET | `/equipos?estado=&categoria=&buscar=` | Inventario completo con `solicitado`, `disponible` y `total_prestamos`. | 200 / 400 |
| POST | `/equipos` | Alta de equipo. | 201 / 400 / 409 |
| PUT | `/equipos/:id` | Edición completa del equipo. | 200 / 400 / 404 / 409 |
| PATCH | `/equipos/:id/estado` | Reparar / baja (`Disponible`, `Dañado`, `Mantenimiento`, `Extraviado`). | 200 / 400 / 404 / 409 |
| DELETE | `/equipos/:id` | Baja física solo sin historial de préstamos. | 200 / 404 / 409 |
| GET | `/categorias` | Listado de categorías con número de equipos. | 200 |
| POST | `/categorias` | Alta de categoría. | 201 / 400 / 409 |
| PUT | `/categorias/:id` | Edición de categoría. | 200 / 400 / 404 / 409 |
| DELETE | `/categorias/:id` | Baja solo si no tiene equipos asignados. | 200 / 400 / 404 / 409 |

### Reportes

| Método | Ruta | Descripción | Estados |
| :--- | :--- | :--- | :--- |
| GET | `/reportes/resumen` | Totales de usuarios (rol/activos), equipos (estado), solicitudes (estado/tipo) y ventanilla (entregas, devoluciones, incidencias). | 200 |
| GET | `/reportes/equipos?limite=10` | Equipos más prestados (histórico). | 200 / 400 |
| GET | `/reportes/danos?limite=10` | Devoluciones con incidencia (`estado_devolucion <> 'Buen estado'`). | 200 / 400 |
| GET | `/reportes/usuarios?limite=10` | Ranking de prestatarios (solicitudes, entregadas, con incidencia). | 200 / 400 |

`limite` se valida entre **1 y 100** (fuera de rango → `400`).

### Ejemplo: crear un usuario

```http
POST /api/admin/usuarios
Authorization: Bearer <token del administrador>
Content-Type: application/json

{ "nombre": "Ana Torres", "email": "ana.torres@labcontrol.com", "password": "claveSegura1", "rol": "ROLE_STUDENT" }
```

Respuesta `201`:

```json
{
  "mensaje": "Usuario creado correctamente",
  "usuario": { "id": 6, "nombre": "Ana Torres", "email": "ana.torres@labcontrol.com", "rol": "ROLE_STUDENT", "activo": true }
}
```

### Ejemplo: baja lógica de un usuario

```http
PATCH /api/admin/usuarios/6/estado
Authorization: Bearer <token del administrador>
Content-Type: application/json

{ "activo": false }
```

A partir de ese momento el usuario recibe `403` al intentar iniciar sesión y desaparece de la búsqueda
de prestatarios de ventanilla.

### Ejemplo: resumen de indicadores

```http
GET /api/admin/reportes/resumen
Authorization: Bearer <token del administrador>
```

```json
{
  "resumen": {
    "usuarios": { "total": 5, "activos": 4, "inactivos": 1, "porRol": { "ROLE_ADMIN": 1, "ROLE_TEACHER": 1, "ROLE_STUDENT": 2, "ROLE_LAB_ASSISTANT": 1 } },
    "equipos": { "total": 5, "disponibles": 4, "porEstado": { "Disponible": 4, "Mantenimiento": 1 } },
    "solicitudes": { "total": 3, "porEstado": { "Pendiente": 1, "Autorizada": 1, "Finalizada": 1 }, "porTipo": { "Estudiante": 2, "Cátedra": 1 } },
    "ventanilla": { "entregas": 2, "devoluciones": 1, "incidencias": 1 }
  }
}
```

---

## 3. Reglas de negocio implementadas

1. **Alta de usuarios:** valida `nombre` (2–120), `email` (formato y unicidad → `409`), `rol` dentro de
   `UsuarioModel.ROLES` y `password` de al menos 8 caracteres; se guarda con **bcrypt** y nunca se devuelve el hash.
2. **Edición:** actualiza `nombre`, `email` y `rol`; rechaza correos ya usados por otro usuario (`409`).
3. **Baja lógica:** `PATCH /usuarios/:id/estado` con `activo: false`; el login responde `403` para usuarios
   inactivos y `VentanillaModel.buscarPrestatarios` solo devuelve usuarios activos.
4. **Baja física:** `DELETE` solo si el usuario no tiene solicitudes ni movimientos; en caso contrario `409`
   con el detalle de dependencias y la sugerencia de desactivarlo.
5. **Protección del último administrador:** no se puede desactivar, eliminar ni cambiar de rol al último
   `ROLE_ADMIN` activo (`409`).
6. **Sin auto-bloqueo:** un administrador no puede desactivarse ni eliminarse a sí mismo (`400`).
7. **Inventario:** alta/edición valida `codigo_inventario` único (→ `409`), `nombre`, `categoría` existente
   (o `null`) y `estado` dentro de los estados administrables.
8. **Estado `Prestado`:** lo controla exclusivamente la ventanilla; el administrador no puede fijarlo ni por
   alta/edición ni por `PATCH /equipos/:id/estado` (`400`).
9. **Reparación / baja de equipos:** `PATCH /equipos/:id/estado` permite `Dañado`/`Mantenimiento` →
   `Disponible`, pero responde `409` si el equipo está en una solicitud activa (préstamo o reserva).
10. **Bajas de inventario:** `DELETE /equipos/:id` solo si el equipo nunca participó en una solicitud;
    en caso contrario `409` sugiriendo `Extraviado` (baja lógica vía estado).
11. **Categorías:** nombre único (`409`); no se elimina una categoría con equipos asignados (`409`).
12. **Reportes de incidencias:** se alimentan de `movimientos_ventanilla` (`estado_devolucion`,
    `danos_reportados`, `equipos_afectados`), no de la tabla de equipos.

---

## 4. Vista web del administrador (`/admin`)

1. Iniciar sesión en `http://localhost:5000/login` con `admin@labcontrol.com` / `admin123`.
2. Presionar **“Entrar al panel de Administrador →”**.
3. Pestañas disponibles:
   - **Usuarios:** listado con filtros (texto, rol y estado), alta/edición de cuentas, cambio de contraseña,
     activar/desactivar y eliminar. Chips de rol y estado, con el número de solicitudes de cada usuario.
   - **Inventario:** filtros por estado, categoría y texto; alta/edición de equipos; cambio rápido de estado
     (`Disponible`/`Dañado`/`Mantenimiento`/`Extraviado`) y eliminación. Muestra préstamos históricos por equipo.
   - **Categorías:** alta/edición/eliminación de categorías con el número de equipos asignados.
   - **Reportes:** tarjetas de resumen (usuarios activos, equipos disponibles, entregas, devoluciones con daños)
     y tres tablas: equipos más prestados, devoluciones con incidencias y ranking de usuarios.
4. Indicadores superiores: usuarios registrados, equipos en inventario, solicitudes totales e incidencias.
5. La vista guarda el JWT en `localStorage` (`labcontrol_token`, `labcontrol_usuario`), redirige a `/login`
   sin sesión y bloquea el acceso si el rol no es `ROLE_ADMIN`.

### Flujo manual sugerido

1. Como **administrador**: crear un usuario alumno con contraseña válida; intentar crearlo de nuevo con el
   mismo correo (error `409`).
2. Editar el usuario, cambiar su contraseña, desactivarlo e intentar iniciar sesión con él (`403`); reactivarlo.
3. Crear una categoría y un equipo; marcarlo como `Dañado` y luego repararlo a `Disponible`; intentar
   ponerlo en `Prestado` (error `400`).
4. Intentar eliminar al propio administrador (`400`) y degradar al último administrador (`409`).
5. Revisar la pestaña **Reportes** para ver el resumen y las tablas alimentadas por la ventanilla.

---

## 5. Cómo ejecutar y probar

```powershell
cd backend
npm install             # instala dependencias (si es una máquina nueva)
npm run db:init         # crea la base, aplica el esquema/migraciones y carga el seed
npm start               # levanta la API y las vistas en http://localhost:5000
npm run test:admin      # 51 pruebas de integración (en otra terminal)
npm run test:alumno     # 29 pruebas del módulo Alumno (regresión)
npm run test:docente    # 38 pruebas del módulo Docente (regresión)
npm run test:encargado  # 36 pruebas del módulo Encargado (regresión)
```

Resultado esperado: **51 aprobadas, 0 fallidas** (administrador), **29** (alumno), **38** (docente) y
**36** (encargado).

Pruebas de administrador cubiertas: login de los cuatro roles, `401` sin token y `403` para alumno/docente/
encargado, listado y filtros de usuarios, detalle `404`, alta (`400` contraseña/rol, `409` duplicado),
edición (`409` correo repetido), cambio de contraseña (`400`/`200`), baja y alta lógica (login `403` en
inactivo, `400` sin estado, `400` auto-bloqueo, `409` último administrador), eliminación (`409` con
historial, `400` auto-eliminación, `200` sin historial), inventario y filtros, CRUD de categorías
(`409` con equipos), CRUD de equipos (`409` código duplicado, `400` estado `Prestado`), cambio de estado
(`400` `Prestado`, reparación a `Disponible`), protecciones de borrado con historial y los cuatro reportes
(`400` con `limite` fuera de rango).

> El script genera su **propio historial** (crea una solicitud como alumno) para validar las protecciones
> de borrado y **limpia al final** todo lo que crea (`limpiarDatosDePrueba`), por lo que puede ejecutarse
> repetidamente.

---

## 6. Estado del proyecto

| Módulo | Estado |
| :--- | :--- |
| Alumno | ✅ Completado (`MODULO_ALUMNO.md`) |
| Docente | ✅ Completado (`MODULO_DOCENTE.md`) |
| Encargado (ventanilla) | ✅ Completado (`MODULO_ENCARGADO.md`) |
| **Administrador** | ✅ Completado (este documento) |
| Frontend React (FE-01/FE-02) | ⏳ Pendiente: consumir estos endpoints y retirar las cuentas demo del login en producción. |

### Notas

- Las vistas HTML (`/alumno`, `/docente`, `/encargado`, `/admin`) son paneles de prueba; el frontend React
  reutilizará los mismos endpoints `/api`.
- Los equipos `Dañado`/`Mantenimiento` que deja el check-in con incidencia pueden repararse desde el panel
  de administrador (`PATCH /equipos/:id/estado` → `Disponible`).
- `movimientos_ventanilla` alimenta los reportes de daños y el historial por usuario.
