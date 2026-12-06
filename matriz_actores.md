# Matriz de Actores, Responsabilidades y Módulos - LabControl

## 1. Clasificación de Actores

### Actores Principales (Usuarios directos del sistema en su operación diaria)
1. **Alumno:** Usuario solicitante del recurso tecnológico con fines académicos.
2. **Docente:** Usuario supervisor y autoridad académica encargada de validar las solicitudes de préstamo de los alumnos, y solicitante directo de recursos para sus actividades académicas/investigación.
3. **Encargado de Laboratorio:** Operador físico responsable de la ventanilla de los laboratorios, encargado de la entrega (Check-out) y recepción (Check-in) de equipos, así como de la revisión física y técnica (hardware/software) de los recursos.

### Actores Secundarios (Gestión administrativa y soporte)
4. **Administrador del Sistema:** Responsable técnico y administrativo de la plataforma, encargado de la gestión de usuarios, altas/bajas de inventario y configuración general.

---

## 2. Matriz de Actores, Responsabilidades y Permisos

| Actor | Responsabilidades principales | Operaciones permitidas | Permisos necesarios (Privilegios / Roles) |
| :--- | :--- | :--- | :--- |
| **Alumno** | - Solicitar equipos de laboratorio.<br>- Consultar estado de solicitudes y préstamos activos.<br>- Devolver equipos en tiempo y forma. | - Consultar catálogo y disponibilidad.<br>- Crear y cancelar solicitudes propias.<br>- Consultar historial y estado de solicitudes propias. | - `ROLE_STUDENT`<br>- Permisos CRUD acotados solo a recursos y solicitudes propias. |
| **Docente** | - Supervisar actividades académicas.<br>- Autorizar/rechazar solicitudes de alumnos.<br>- Solicitar equipos para uso propio o de cátedra ante el encargado de laboratorio. | - Consultar catálogo y disponibilidad.<br>- Visualizar y autorizar/rechazar solicitudes de alumnos.<br>- Solicitar equipos directamente al Encargado de Laboratorio. | - `ROLE_TEACHER`<br>- Permisos para aprobar solicitudes de alumnos y crear solicitudes propias en ventanilla. |
| **Encargado de Laboratorio** | - Controlar la entrega (Check-out) y recepción (Check-in).<br>- Realizar pruebas previas de hardware y software antes de cada entrega.<br>- Registrar daños o incidencias. | - Visualizar solicitudes autorizadas.<br>- Registrar entrega (con validación de pruebas previas).<br>- Registrar recepción/devolución y estado técnico.<br>- Procesar préstamos directos en ventanilla a alumnos y docentes. | - `ROLE_LAB_ASSISTANT`<br>- Permisos sobre el módulo de ventanilla y control de movimientos e inventario físico. |
| **Administrador** | - Administrar el catálogo global de equipos y recursos.<br>- Gestionar altas, bajas y roles de usuarios.<br>- Supervisar auditorías y reportes generales. | - Gestión completa (CRUD) de usuarios.<br>- Gestión completa (CRUD) de equipos, categorías y ubicaciones.<br>- Acceso a reportes globales e historial completo. | - `ROLE_ADMIN`<br>- Permisos totales (Superusuario / Control total del sistema). |

---

## 3. Matriz de Relación: Actores vs. Módulos Funcionales

| Módulo Funcional | Alumno | Docente | Encargado de Laboratorio | Administrador |
| :--- | :---: | :---: | :---: | :---: |
| **1. Autenticación y Perfil** | Lectura / Edición propia | Lectura / Edición propia | Lectura / Edición propia | Control Total |
| **2. Catálogo y Disponibilidad** | Solo Lectura | Solo Lectura | Solo Lectura | Control Total (CRUD) |
| **3. Módulo de Solicitudes** | Creación / Consulta propia | Consulta / **Autorización** / Solicitud propia | Gestión de Ventanilla | Supervisión / Historial |
| **4. Módulo de Ventanilla (Check-in / Check-out)** | Ninguno | Ninguno | **Control Total (Ejecución y Pruebas)** | Supervisión / Historial |
| **5. Gestión de Incidencias y Daños** | Consulta (si aplica) | Consulta | **Registro de Pruebas y Daños** | Supervisión / Baja de Inventario |
| **6. Administración de Usuarios** | Ninguno | Ninguno | Ninguno | **Control Total (CRUD)** |

---

## 4. Resolución de Conflictos y Reglas Refinadas

Con base en las observaciones planteadas, los puntos críticos quedan resueltos y normados de la siguiente manera:

1. **Conflicto de Autorización Propia (Autopréstamo de Docentes):**
   - *Regla:* Cuando un **Docente** requiera un equipo para su uso personal, de investigación o de clase, **debe solicitar el préstamo directamente con el Encargado de Laboratorio en ventanilla**. Al tratarse de un docente, el encargado procesará el préstamo de manera directa (ventanilla), evitando requerir una autorregulación o validación de otro docente.

2. **Segregación de Funciones en Ventanilla (Préstamos directos):**
   - *Regla:* El **Encargado de Laboratorio** tiene la facultad y el permiso explícito en el sistema para realizar **préstamos directos en ventanilla** tanto a **alumnos** (en casos justificados presenciales o prácticas de última hora) como a **docentes**, registrando la operación con trazabilidad total en la plataforma.

3. **Responsabilidad ante Daños Ocultos (Pruebas Previas obligatorias):**
   - *Regla:* Para mitigar cualquier disputa sobre el estado de los equipos, el **Encargado de Laboratorio tiene la obligación de realizar pruebas de hardware y software previas** a la entrega del recurso. El sistema incluirá un checklist digital obligatorio o confirmación de pruebas al momento del Check-out, garantizando que el equipo se entrega en óptimas condiciones y eliminando falsos reportes de daños ocultos por parte del usuario final.

