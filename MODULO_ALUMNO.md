# Módulo de Alumno - LabControl

Implementación del **módulo de Alumno** (`ROLE_STUDENT`) según `matriz_actores.md`:
consultar catálogo y disponibilidad, crear y cancelar solicitudes propias y consultar su historial.

> El módulo se construyó como una porción vertical completa (base de datos → modelo → controlador → rutas → vista),
> de modo que cuando se cree la app React (FE-01/FE-02) reutilice exactamente los mismos endpoints.

---

## 1. Archivos creados / modificados

| Archivo | Tipo | Descripción |
| :--- | :--- | :--- |
| `backend/src/models/EquipoModel.js` | Nuevo | Consultas de categorías, catálogo con disponibilidad calculada y validación de equipos ocupados. |
| `backend/src/models/SolicitudModel.js` | Nuevo | Creación transaccional de solicitudes, historial, detalle y cancelación. |
| `backend/src/controllers/equipmentController.js` | Nuevo | Endpoints de catálogo (categorías, listado filtrado, detalle). |
| `backend/src/controllers/requestController.js` | Nuevo | Endpoints de solicitudes (docentes, crear, historial, detalle, cancelar). |
| `backend/src/routes/equipmentRoutes.js` | Nuevo | Rutas `/api/equipos`. |
| `backend/src/routes/requestRoutes.js` | Nuevo | Rutas `/api/solicitudes` con `verificarRoles`. |
| `backend/src/views/alumno.html` | Nuevo | Panel web del alumno (catálogo, nueva solicitud, mis solicitudes). |
| `backend/src/app.js` | Modificado | Monta `/api/equipos`, `/api/solicitudes` y sirve la vista `/alumno`. |
| `backend/src/views/login.html` | Modificado | Muestra el enlace **“Entrar al panel de Alumno”** cuando el rol es `ROLE_STUDENT`. |
| `backend/scripts/initDb.js` | Modificado | Migración idempotente que agrega el estado `Cancelada` al ENUM de solicitudes. |
| `database/schema.sql` | Modificado | `estado_solicitud` ahora incluye `Cancelada`. |
| `backend/scripts/testModuloAlumno.js` | Nuevo | 29 pruebas de integración del módulo (`npm run test:alumno`). |
| `backend/package.json` | Modificado | Nuevo script `test:alumno`. |

---

## 2. Endpoints de la API

Todas las rutas exigen **JWT válido** (`Authorization: Bearer <token>`).

| Método | Ruta | Roles | Descripción |
| :--- | :--- | :--- | :--- |
| GET | `/api/equipos/categorias` | Todos | Lista las categorías para filtros. |
| GET | `/api/equipos?categoria=1&buscar=laptop` | Todos | Catálogo con `estado`, `solicitado` y `disponible` calculados. |
| GET | `/api/equipos/:id` | Todos | Detalle de un equipo. |
| GET | `/api/solicitudes/docentes` | Todos | Docentes (`ROLE_TEACHER`) que pueden autorizar. |
| POST | `/api/solicitudes` | `ROLE_STUDENT` | Crea una solicitud con uno o varios equipos. |
| GET | `/api/solicitudes/mis-solicitudes` | Autenticado | Historial propio (equipos concatenados, docente, fechas, estado). |
| GET | `/api/solicitudes/:id` | Dueño, Admin, Encargado, Docente | Detalle con arreglo de equipos. |
| PATCH | `/api/solicitudes/:id/cancelar` | `ROLE_STUDENT` (dueño) | Pasa la solicitud de `Pendiente` a `Cancelada`. |

### Ejemplo de creación

```http
POST /api/solicitudes
Authorization: Bearer <token>
Content-Type: application/json

{
  "docenteId": 3,
  "fechaEstimadaDevolucion": "2026-06-20T10:00",
  "justificacion": "Práctica de laboratorio de redes del curso de Redes de Computadoras.",
  "equipos": [1, 3]
}
```

Respuesta `201`:

```json
{
  "mensaje": "Solicitud registrada. Queda pendiente de autorización por el docente.",
  "solicitud": {
    "id": 1,
    "estado_solicitud": "Pendiente",
    "usuario_id": 4,
    "docente_id": 3,
    "equipos": [{ "equipo_id": 1, "codigo_inventario": "LAP-001" }]
  }
}
```

---

## 3. Reglas de negocio implementadas

1. **Disponibilidad real:** un equipo figura como `disponible` solo si su `estado` es `Disponible` **y** no pertenece a una solicitud activa (`Pendiente`, `Autorizada` o `Entregada`).
2. **Sin doble reserva:** la creación usa transacción + `SELECT ... FOR UPDATE` sobre los equipos y revalida las solicitudes activas; si otro alumno tomó el equipo responde `409`.
3. **Validaciones de entrada:** mínimo un equipo, docente existente con rol `ROLE_TEACHER` (`404` si no), fecha futura (`400`), justificación de al menos 10 caracteres (`400`).
4. **Aislamiento por dueño:** un alumno solo consulta/cancela sus propias solicitudes; el resto de roles puede consultar pero no cancelar (`403`).
5. **Cancelación controlada:** solo de `Pendiente` → `Cancelada` (soft delete, conserva trazabilidad); al cancelar, los equipos vuelven a estar disponibles. Se impide cancelar dos veces (`409`).
6. **Roles:** `POST /api/solicitudes` y `PATCH .../cancelar` usan `verificarRoles('ROLE_STUDENT')`; el catálogo es de solo lectura para todos los roles autenticados.

---

## 4. Vista web del alumno (`/alumno`)

1. Iniciar sesión en `http://localhost:5000/login` con `alumno@labcontrol.com` / `alumno123`.
2. Presionar **“Entrar al panel de Alumno →”**.
3. Pestañas disponibles:
   - **Catálogo:** búsqueda por texto (con *debounce*), filtro por categoría, tarjeta por equipo con chip de estado y botón *Solicitar/Quitar*.
   - **Nueva solicitud:** equipos seleccionados, docente autorizante, fecha estimada de devolución (mínimo: ahora, sugerida: mañana 10:00) y justificación.
   - **Mis solicitudes:** historial con chip de estado, docente, fechas, equipos y botón **Cancelar solicitud** cuando está `Pendiente`.
4. La vista guarda el JWT en `localStorage` (`labcontrol_token`, `labcontrol_usuario`), expulsa a `/login` si no hay sesión y bloquea el acceso si el rol no es `ROLE_STUDENT`.

---

## 5. Cómo ejecutar y probar

```powershell
cd backend
npm run db:init        # crea/migra tablas y aplica el ENUM 'Cancelada'
npm start              # levanta la API y las vistas
npm run test:alumno    # 29 pruebas de integración (en otra terminal)
```

Resultado esperado: **29 aprobadas, 0 fallidas**. El script elimina al final las solicitudes que creó, por lo que puede ejecutarse repetidamente.

Pruebas cubiertas: login por rol, categorías, catálogo, disponibilidad, filtros y búsqueda, 401 sin token, docentes, creación válida, invalidaciones (`400`/`404`/`409`), restricción de rol (`403`), historial, detalle por dueño/admin/docente, `404` inexistente, cancelación, doble cancelación (`409`) y liberación de equipos.

---

## 6. Pendientes para completar el sistema

- **Módulo Docente:** ✅ Completado — autorización/rechazo de solicitudes y solicitudes de cátedra (ver `MODULO_DOCENTE.md`).
- **Módulo Encargado:** ✅ Completado — ventanilla con check-out/check-in, pruebas previas obligatorias y registro de daños (`movimientos_ventanilla`). Ver `MODULO_ENCARGADO.md`.
- **Módulo Administrador:** ✅ Completado — CRUD de usuarios e inventario/categorías y reportes globales. Ver `MODULO_ADMIN.md`.
- **Frontend React (FE-01/FE-02):** consumir estos mismos endpoints y retirar los botones de cuentas demo del login para producción.
