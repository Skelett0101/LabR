# Módulo de Encargado de Laboratorio (Ventanilla) - LabControl

Implementación del **módulo de Encargado de Laboratorio** (`ROLE_LAB_ASSISTANT`) según `matriz_actores.md`:
entregar y recibir equipos (**check-out / check-in**), exigir las **pruebas previas de hardware y software**,
registrar daños e incidencias y procesar **préstamos directos** en el mostrador.

> Se construyó como porción vertical completa (base de datos → modelo → controlador → rutas → vista),
> reutilizando la infraestructura de los módulos de Alumno y Docente para que el futuro frontend React
> consuma los mismos endpoints.

---

## 1. Archivos creados / modificados

| Archivo | Tipo | Descripción |
| :--- | :--- | :--- |
| `backend/src/views/encargado.html` | Nuevo | Panel web del encargado (por entregar, en préstamo, préstamo directo y movimientos/daños). |
| `backend/src/models/VentanillaModel.js` | Nuevo | Consultas de bandejas, búsqueda de prestatarios, transacciones de check-out/check-in, préstamo directo e historial de movimientos. |
| `backend/src/controllers/ventanillaController.js` | Nuevo | Endpoints del módulo, validaciones de entrada y traducción de errores de estado a HTTP. |
| `backend/src/routes/ventanillaRoutes.js` | Nuevo | Rutas `/api/ventanilla/*` protegidas con JWT y `verificarRoles('ROLE_LAB_ASSISTANT','ROLE_ADMIN')`. |
| `backend/scripts/testModuloVentanilla.js` | Nuevo | 36 pruebas de integración del módulo (`npm run test:encargado`). |
| `database/schema.sql` | Modificado | Nueva tabla `movimientos_ventanilla`; `solicitudes_prestamo.tipo_solicitud` (`Estudiante`/`Cátedra`/`Directa`). |
| `backend/scripts/initDb.js` | Modificado | Migraciones idempotentes: tabla de movimientos, `tipo_solicitud` y sus tres columnas de detalle. |
| `backend/src/models/SolicitudModel.js` | Modificado | `crear()` dividido en envoltorio transaccional + `insertar(conexion, …)` reutilizable; `tipoSolicitud` en el alta y en todas las consultas. |
| `backend/src/controllers/requestController.js` | Modificado | Las solicitudes de cátedra se registran con `tipoSolicitud: 'Cátedra'` y `estadoInicial: 'Autorizada'`. |
| `backend/src/app.js` | Modificado | Monta `/api/ventanilla` y sirve la vista `/encargado`. |
| `backend/src/views/login.html` | Modificado | Muestra el enlace **“Entrar al panel de Encargado”** cuando el rol es `ROLE_LAB_ASSISTANT`. |
| `backend/package.json` | Modificado | Nuevo script `test:encargado`. |

---

## 2. Endpoints de la API

Todas las rutas exigen **JWT válido** y rol `ROLE_LAB_ASSISTANT` o `ROLE_ADMIN` (`401` sin token, `403` con otro rol).

| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| GET | `/api/ventanilla/pendientes` | Solicitudes `Autorizada` listas para entrega (incluye `tipo_solicitud`, `total_equipos`, `equipos` y `fecha_entrega`). |
| GET | `/api/ventanilla/activos` | Solicitudes `Entregada` pendientes de devolución; devuelve `total`, `atrasadas` y el flag `atrasada` por solicitud. |
| GET | `/api/ventanilla/usuarios?buscar=` | Alumnos y docentes que pueden recibir un préstamo directo (máx. 20, búsqueda por nombre o correo). |
| POST | `/api/ventanilla/:id/checkout` | `Autorizada` → `Entregada`; equipos → `Prestado`; exige `pruebasPreviasOk: true`. |
| POST | `/api/ventanilla/:id/checkin` | `Entregada` → `Finalizada` (buen estado) o `Devuelta` (con daños/mantenimiento); actualiza el estado técnico de los equipos. |
| POST | `/api/ventanilla/prestamos-directos` | Crea la solicitud ya `Entregada` con `tipo_solicitud = 'Directa'` y registra el check-out en la misma transacción. |
| GET | `/api/ventanilla/movimientos?limite=50&soloDanos=1` | Historial de entregas y devoluciones (`limite` 1-200; `soloDanos=1` filtra incidencias). |

### Ejemplo de entrega (check-out)

```http
POST /api/ventanilla/12/checkout
Authorization: Bearer <token del encargado>
Content-Type: application/json

{ "pruebasPreviasOk": true, "observaciones": "Equipos entregados con cargadores." }
```

Respuesta `200`:

```json
{
  "mensaje": "Entrega registrada (Check-out). El equipo queda en préstamo.",
  "solicitud": { "id": 12, "estado_solicitud": "Entregada", "tipo_solicitud": "Estudiante", "equipos": ["…"] }
}
```

### Ejemplo de devolución con daños (check-in)

```http
POST /api/ventanilla/12/checkin
Authorization: Bearer <token del encargado>
Content-Type: application/json

{
  "estadoDevolucion": "Con daños",
  "equiposAfectados": [7],
  "danosReportados": "La pantalla del equipo 7 presenta una fisura en la esquina superior.",
  "observaciones": "Se recibe sin el cable de red."
}
```

Respuesta `200`:

```json
{
  "mensaje": "Devolución registrada con incidencia (Check-in). Los equipos afectados quedan fuera de servicio.",
  "solicitud": { "id": 12, "estado_solicitud": "Devuelta", "equipos": ["…"] }
}
```

> `estadoDevolucion` acepta exactamente: `Buen estado`, `Con daños` o `Requiere mantenimiento`.

---

## 3. Reglas de negocio implementadas

1. **Check-out solo de solicitudes `Autorizada`:** cualquier otro estado responde `409` con el estado actual (evita entregas dobles). Una solicitud inexistente responde `404`.
2. **Pruebas previas obligatorias:** `POST /:id/checkout` exige `pruebasPreviasOk: true` (acepta `true`, `1`, `"true"`, `"on"`, `"si"`); sin ello responde `400`. El panel muestra un *checkbox* que debe marcarse en cada entrega.
3. **Equipos físicamente disponibles:** antes de entregar se revalida que cada equipo siga en estado `Disponible`; si alguno fue dañado o está en mantenimiento responde `409` con el listado (`EQUIPOS_NO_DISPONIBLES`).
4. **Transiciones del check-out:** la solicitud pasa a `Entregada`, los equipos a `Prestado` y se inserta un movimiento `Check-out (Entrega)` con encargado, pruebas previas, observaciones y fecha.
5. **Check-in solo de solicitudes `Entregada`:** otro estado responde `409`; el cuerpo debe traer un `estadoDevolucion` válido (`400` si falta o es desconocido).
6. **Devolución con incidencia:** si el estado no es `Buen estado` se exige al menos un equipo afectado (`400`) y la descripción del daño (`400`). Los equipos afectados quedan `Dañado` o `Mantenimiento`; el resto vuelve a `Disponible`.
7. **Estados finales de la solicitud:** sin incidencia queda `Finalizada`; con incidencia queda `Devuelta` (el equipo afectado permanece fuera de servicio hasta que el Administrador lo repare).
8. **Trazabilidad de daños:** cada check-in guarda `estado_devolucion`, `danos_reportados`, `equipos_afectados` (JSON con id/código/nombre) y `observaciones` en `movimientos_ventanilla`; `GET /movimientos?soloDanos=1` filtra solo incidencias.
9. **Préstamo directo:** para alumnos (casos justificados) y docentes; valida prestatario existente (`404`), fecha futura (`400`), justificación de 10–500 caracteres (`400`), al menos un equipo (`400`), pruebas previas (`400`) y disponibilidad real (`409`). La solicitud nace **`Entregada`** con `tipo_solicitud = 'Directa'`, el encargado como aval (`docente_id`) y se registra el check-out en la misma transacción.
10. **Historial acotado:** `GET /movimientos` valida `limite` entre 1 y 200 (`400` fuera de rango, por defecto 50) y devuelve `total`, `soloDanos` y los movimientos con prestatario, equipos y encargado.
11. **Aislamiento por rol:** alumnos y docentes reciben `403` en todos los endpoints de ventanilla; sin token, `401`. El `ROLE_ADMIN` puede operar la ventanilla como supervisor.
12. **Concurrencia:** check-out, check-in y préstamo directo corren en transacción con `SELECT ... FOR UPDATE`, por lo que dos encargados no pueden entregar o devolver la misma solicitud a la vez.

---

## 4. Vista web del encargado (`/encargado`)

1. Iniciar sesión en `http://localhost:5000/login` con `encargado@labcontrol.com` / `encargado123`.
2. Presionar **“Entrar al panel de Encargado →”**.
3. Pestañas disponibles:
   - **Por entregar:** tarjetas de solicitudes `Autorizada` con prestatario, tipo (`Estudiante`/`Cátedra`), equipos, justificación y fechas. Incluye observaciones opcionales, el *checkbox* de pruebas previas y el botón **Registrar entrega**.
   - **En préstamo:** préstamos activos con marca de atraso; formulario de **check-in** con estado técnico (buen estado / con daños / requiere mantenimiento), selección de equipos afectados, descripción del daño y observaciones.
   - **Préstamo directo:** buscador de alumnos/docentes con *debounce*, equipos seleccionados, fecha estimada de devolución, justificación, observaciones y pruebas previas; catálogo con chips *Disponible / Reservado / Prestado / Dañado*.
   - **Movimientos y daños:** historial de check-out/check-in con filtro “solo daños e incidencias”, equipos afectados y descripción de la incidencia.
4. Indicadores superiores: solicitudes por entregar (contador en la pestaña), préstamos activos (contador), devoluciones atrasadas y equipos disponibles.
5. La vista guarda el JWT en `localStorage` (`labcontrol_token`, `labcontrol_usuario`), redirige a `/login` sin sesión y bloquea el acceso si el rol no es `ROLE_LAB_ASSISTANT` (el `ROLE_ADMIN` también puede abrirla).

### Flujo manual sugerido

1. Como **alumno**: crear una solicitud; como **docente**: autorizarla.
2. Como **encargado**: en “Por entregar” intentar entregar sin marcar las pruebas previas (error) y luego entregar correctamente; la solicitud desaparece de la bandeja y aparece en “En préstamo”.
3. Como **encargado**: devolver `Con daños` indicando un equipo afectado; verificar en “Movimientos y daños” que queda registrado y que el equipo aparece como `Dañado` en el catálogo (ya no se puede prestar).
4. Como **encargado**: registrar un **préstamo directo** a un alumno y devolverlo en buen estado; la solicitud queda `Finalizada`.
5. Como **alumno**: comprobar que `/api/ventanilla/pendientes` responde `403`.

---

## 5. Cómo ejecutar y probar

```powershell
cd backend
npm run db:init         # aplica el esquema y las migraciones (movimientos_ventanilla, tipo_solicitud)
npm start               # levanta la API y las vistas en http://localhost:5000
npm run test:encargado  # 36 pruebas de integración (en otra terminal)
npm run test:alumno     # 29 pruebas del módulo anterior (regresión)
npm run test:docente    # 38 pruebas del módulo de Docente (regresión)
```

Resultado esperado: **36 aprobadas, 0 fallidas** (encargado), **29** (alumno) y **38** (docente).

Pruebas cubiertas: login de los cuatro roles, `401` sin token y `403` para alumno/docente, bandejas de pendientes y activos, búsqueda de prestatarios, autorización previa de una solicitud, check-out con validaciones (`400` sin pruebas previas, `409` duplicado, `404` inexistente), check-in en buen estado y con daños (equipo `Dañado` vs `Disponible`), préstamo directo con validaciones (`404` prestatario, `400` fecha/justificación/equipos/pruebas, `409` equipos ocupados) y su check-in hasta `Finalizada`, e historial de movimientos con `soloDanos` y validación de `limite`.

> El script reutiliza los equipos del inventario y **limpia al final** las solicitudes y movimientos que crea (`limpiarDatosDePrueba`), por lo que puede ejecutarse repetidamente. Requiere al menos **dos equipos disponibles**.

---

## 6. Estado del proyecto

| Módulo | Estado |
| :--- | :--- |
| Alumno | ✅ Completado (`MODULO_ALUMNO.md`) |
| Docente | ✅ Completado (`MODULO_DOCENTE.md`) |
| **Encargado (ventanilla)** | ✅ Completado (este documento) |
| Administrador | ✅ Completado (`MODULO_ADMIN.md`): CRUD de usuarios, inventario/categorías y reportes globales. |
| Frontend React (FE-01/FE-02) | ⏳ Pendiente: consumir estos endpoints y retirar las cuentas demo del login en producción. |

### Notas para el módulo Administrador

- Los equipos `Dañado`/`Mantenimiento` los deja el check-in con incidencia: el Administrador debe poder **repararlos** (volver a `Disponible`) o darlos de baja.
- `movimientos_ventanilla` (`equipos_afectados`, `estado_devolucion`, `danos_reportados`) ya entrega la información necesaria para los reportes de daños y el historial por usuario.
- Los préstamos directos quedan como solicitudes `Entregada`/`Finalizada` con `tipo_solicitud = 'Directa'` y el encargado en `docente_id`, útil para auditar la ventanilla.

