# Módulo de Docente - LabControl

Implementación del **módulo de Docente** (`ROLE_TEACHER`) según `matriz_actores.md`:
consultar catálogo y disponibilidad, **autorizar o rechazar** las solicitudes de los alumnos
y registrar **solicitudes propias de cátedra** que se entregan directamente en ventanilla.

> Se construyó como porción vertical completa (base de datos → modelo → controlador → rutas → vista),
> reutilizando la infraestructura del módulo de Alumno para que el futuro frontend React consuma los mismos endpoints.

---

## 1. Archivos creados / modificados

| Archivo | Tipo | Descripción |
| :--- | :--- | :--- |
| `backend/src/views/docente.html` | Nuevo | Panel web del docente (bandeja de autorizaciones, catálogo, solicitud de cátedra y mis solicitudes). |
| `backend/scripts/testModuloDocente.js` | Nuevo | 38 pruebas de integración del módulo (`npm run test:docente`). |
| `database/schema.sql` | Modificado | `solicitudes_prestamo` incorpora `comentario_docente` (motivo de rechazo) y `fecha_decision`. |
| `backend/scripts/initDb.js` | Modificado | Migración idempotente que agrega esas dos columnas si no existen. |
| `backend/src/models/SolicitudModel.js` | Modificado | `crear` acepta estado inicial; nuevos `listarPorDocente`, `listarTodas`, `decidir`; `cancelar` con estados permitidos; `findById` devuelve comentario y fecha de decisión. |
| `backend/src/controllers/requestController.js` | Modificado | Nuevos `crearCatedra`, `porAutorizar`, `autorizarSolicitud`, `rechazarSolicitud` y cancelación ampliada al docente dueño. |
| `backend/src/routes/requestRoutes.js` | Modificado | Nuevas rutas `/por-autorizar`, `/catedra`, `/:id/autorizar`, `/:id/rechazar`; `/:id/cancelar` acepta alumno y docente. |
| `backend/src/app.js` | Modificado | Sirve la vista `/docente`. |
| `backend/src/views/login.html` | Modificado | Muestra el enlace **“Entrar al panel de Docente”** cuando el rol es `ROLE_TEACHER`. |
| `backend/package.json` | Modificado | Nuevo script `test:docente`. |

---

## 2. Endpoints de la API

Todas las rutas exigen **JWT válido** (`Authorization: Bearer <token>`).

| Método | Ruta | Roles | Descripción |
| :--- | :--- | :--- | :--- |
| GET | `/api/equipos` · `/api/equipos/categorias` | Todos | Catálogo y disponibilidad (solo lectura para el docente). |
| GET | `/api/solicitudes/por-autorizar` | `ROLE_TEACHER`, `ROLE_ADMIN` | Bandeja: solicitudes asignadas al docente (el admin ve todas). Devuelve `total`, `pendientes` y `solicitudes`. |
| PATCH | `/api/solicitudes/:id/autorizar` | Docente asignado o `ROLE_ADMIN` | `Pendiente` → `Autorizada`; registra `fecha_decision`. |
| PATCH | `/api/solicitudes/:id/rechazar` | Docente asignado o `ROLE_ADMIN` | `Pendiente` → `Rechazada`; exige `comentario` (motivo, máx. 500) y libera los equipos. |
| POST | `/api/solicitudes/catedra` | `ROLE_TEACHER` | Solicitud propia del docente: nace **`Autorizada`** (pre-autorizada) y pasa directo a ventanilla. |
| GET | `/api/solicitudes/mis-solicitudes` | Autenticado | Historial propio (incluye las cátedras del docente). |
| GET | `/api/solicitudes/:id` | Dueño, Admin, Encargado, Docente | Detalle con equipos, justificación, comentario y fecha de decisión. |
| PATCH | `/api/solicitudes/:id/cancelar` | Dueño (`ROLE_STUDENT` o `ROLE_TEACHER`) | Alumno: `Pendiente` → `Cancelada`. Docente: `Pendiente`/`Autorizada` → `Cancelada` (solo sus cátedras). |

### Ejemplo de rechazo

```http
PATCH /api/solicitudes/12/rechazar
Authorization: Bearer <token del docente asignado>
Content-Type: application/json

{ "comentario": "El equipo está reservado para una práctica de otra cátedra." }
```

Respuesta `200`:

```json
{
  "mensaje": "Solicitud rechazada. Los equipos quedan disponibles nuevamente.",
  "solicitud": {
    "id": 12,
    "estado_solicitud": "Rechazada",
    "comentario_docente": "El equipo está reservado para una práctica de otra cátedra.",
    "fecha_decision": "2026-06-12T10:22:05.000Z"
  }
}
```

### Ejemplo de solicitud de cátedra

```http
POST /api/solicitudes/catedra
Authorization: Bearer <token del docente>

{
  "fechaEstimadaDevolucion": "2026-06-20T10:00",
  "justificacion": "Demostración práctica de topologías de red para la cátedra.",
  "equipos": [3]
}
```

Respuesta `201` con `estado_solicitud: "Autorizada"`, `usuario_id` = `docente_id` = id del docente autenticado.
---

## 3. Reglas de negocio implementadas

1. **Autorización exclusiva del docente asignado:** solo el docente indicado en `solicitudes_prestamo.docente_id` puede autorizar o rechazar; otro docente recibe `403`. El `ROLE_ADMIN` actúa como supervisor y puede decidir sobre cualquiera.
2. **Solo se deciden solicitudes `Pendiente`:** si ya fue autorizada, rechazada o cancelada responde `409` (evita decisiones dobles o carreras entre docentes).
3. **Rechazo con motivo obligatorio:** el cuerpo debe incluir `comentario` (texto no vacío, máx. 500 caracteres); se guarda en `comentario_docente` y el alumno lo ve en su historial.
4. **Liberación de equipos:** al pasar a `Rechazada` o `Cancelada` la solicitud deja de ser activa, por lo que sus equipos vuelven a figurar como disponibles de inmediato (la disponibilidad solo considera `Pendiente`, `Autorizada` y `Entregada`).
5. **Autorización registra fecha:** cada decisión guarda `fecha_decision = NOW()` para auditoría.
6. **Solicitud de cátedra pre-autorizada:** siguiendo la regla de la matriz (“un docente no se autorregula”), `POST /api/solicitudes/catedra` crea la solicitud con `estado_solicitud = 'Autorizada'`, `usuario_id = docente_id = docente autenticado` y pasa directo a la ventanilla del Encargado, sin requerir la firma de otro docente.
7. **Mismas garantías de concurrencia:** la creación (de alumno y de cátedra) usa transacción + `SELECT ... FOR UPDATE`, revalida equipos activos y responde `409` si otro usuario tomó el equipo, `400` si los equipos no existen.
8. **Cancelación acotada:** el docente solo puede anular **sus propias** solicitudes de cátedra y únicamente en estado `Pendiente` o `Autorizada` (antes de la entrega). No puede anular solicitudes de alumnos (`403`) ni cátedras ya `Entregada`/`Devuelta` (`409`).
9. **Validaciones de entrada (cátedra):** fecha futura obligatoria (`400`), justificación de mínimo 10 caracteres (`400`) y al menos un equipo (`400`).
10. **Aislamiento:** `ROLE_STUDENT` no puede consultar la bandeja (`403`), ni autorizar/rechazar (`403`), ni crear cátedras (`403`).

---

## 4. Vista web del docente (`/docente`)

1. Iniciar sesión en `http://localhost:5000/login` con `docente@labcontrol.com` / `docente123`.
2. Presionar **“Entrar al panel de Docente →”**.
3. Pestañas disponibles:
   - **Por autorizar (bandeja):** tarjetas con alumno y correo, equipos solicitados, justificación, fechas y estado. Filtro por estado (solo pendientes / todas / autorizadas / rechazadas / entregadas), botón **Autorizar** (con confirmación) y **Rechazar** (abre un cuadro para escribir el motivo obligatorio y confirmar).
   - **Catálogo:** búsqueda con *debounce*, filtro por categoría y botón *Añadir/Quitar* de equipos disponibles.
   - **Solicitud de cátedra:** equipos seleccionados, fecha estimada de devolución y motivo académico; la solicitud se registra ya **autorizada**.
   - **Mis solicitudes:** historial de cátedras con chip de estado y botón **Anular solicitud** mientras no haya sido entregada.
4. Indicadores superiores: solicitudes por autorizar (contador también en la pestaña), equipos disponibles y total de solicitudes de cátedra.
5. La vista guarda el JWT en `localStorage` (`labcontrol_token`, `labcontrol_usuario`), redirige a `/login` sin sesión y bloquea el acceso si el rol no es `ROLE_TEACHER`.

### Flujo manual sugerido (dos navegadores o ventanas incógnito)

1. Como **alumno**: crear una solicitud indicando al docente.
2. Como **docente**: en “Por autorizar” verificar que aparece y **Autorizar**; el estado cambia a `Autorizada`.
3. Como **alumno**: crear una segunda solicitud y, como **docente**, **Rechazarla** con un motivo; el alumno ve el comentario y el equipo vuelve a estar disponible en el catálogo.
4. Como **docente**: registrar una **solicitud de cátedra** y verla en “Mis solicitudes” como `Autorizada`; luego **anularla** (pasa a `Cancelada` y libera el equipo).
5. Como **alumno**: comprobar que no puede acceder a `/api/solicitudes/por-autorizar` (403).
---

## 5. Cómo ejecutar y probar

```powershell
cd backend
npm run db:init        # aplica el esquema y las migraciones (Cancelada, comentario_docente, fecha_decision)
npm start              # levanta la API y las vistas en http://localhost:5000
npm run test:docente   # 38 pruebas de integración (en otra terminal)
npm run test:alumno    # 29 pruebas del módulo anterior (regresión)
```

Resultado esperado: **38 aprobadas, 0 fallidas** (docente) y **29 aprobadas, 0 fallidas** (alumno).

Pruebas cubiertas: login de los cuatro roles, 401 sin token, catálogo para docente, creación de solicitud por alumno, bandeja por docente/asignación, aislamiento entre docentes, `403` de alumno, supervisión del admin, autorización + `fecha_decision`, doble autorización (`409`), `404` inexistente, rechazo sin motivo (`400`), rechazo con motivo registrado, doble rechazo (`409`), liberación de equipos, cátedra pre-autorizada, validaciones (`400`), equipos ocupados (`409`), historial propio y cancelación/no-cancelación con liberación final.

> El script crea un **docente suplente temporal** (`docente.suplente@labcontrol.com`) para probar el aislamiento entre docentes y lo elimina al finalizar, junto con las solicitudes creadas (puede ejecutarse repetidamente).

---

## 6. Estado del proyecto

| Módulo | Estado |
| :--- | :--- |
| Alumno | ✅ Completado (`MODULO_ALUMNO.md`) |
| **Docente** | ✅ Completado (este documento) |
| Encargado (ventanilla) | ✅ Completado (`MODULO_ENCARGADO.md`): check-out/check-in, pruebas previas obligatorias, daños (`movimientos_ventanilla`) y préstamo directo. |
| Administrador | ✅ Completado (`MODULO_ADMIN.md`): CRUD de usuarios, inventario/categorías y reportes globales. |
| Frontend React (FE-01/FE-02) | ⏳ Pendiente: consumir estos endpoints y retirar las cuentas demo del login en producción. |

### Notas para el módulo Encargado

- Las solicitudes `Autorizada` (de alumnos) y las de **cátedra** (docente) ya quedan listas para el **check-out**: el encargado solo debe filtrar por `estado_solicitud = 'Autorizada'`.
- Al registrar el check-out debe actualizar la solicitud a `Entregada`, el equipo a `Prestado` y guardar `pruebas_previas_ok` + observaciones en `movimientos_ventanilla`.
- Al check-in: solicitud `Devuelta`/`Finalizada`, equipo de vuelta a `Disponible` y registro de incidencias.
