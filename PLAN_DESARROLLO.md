
### Tarea 2.3: Módulo de Catálogo, Solicitudes y Ventanilla (Backend)
- **Identificador:** `BE-03`
- **Descripción:** Desarrollar los endpoints CRUD para la gestión de equipos, consulta de disponibilidad, creación y autorización de solicitudes de préstamo, y el módulo de ventanilla (Check-in/Check-out con registro de pruebas previas y daños).
- **Archivos que deberán crearse o modificarse:**
  - `backend/src/controllers/equipmentController.js` (Nuevo)
  - `backend/src/routes/equipmentRoutes.js` (Nuevo)
  - `backend/src/controllers/requestController.js` (Nuevo)
  - `backend/src/routes/requestRoutes.js` (Nuevo)
  - `backend/src/controllers/windowController.js` (Nuevo)
  - `backend/src/routes/windowRoutes.js` (Nuevo)
- **Dependencias con otras tareas:** `BE-02`.
- **Resultado esperado:** API REST completa para catálogo, solicitudes, autorizaciones y control de ventanilla con validación de roles.
- **Criterios para considerar terminada la tarea:** Todos los endpoints de negocio operan correctamente y validan reglas de stock, autorización docente y pruebas previas.
- **Pruebas que deberán realizarse:** Pruebas de integración de la API con Postman o cliente HTTP para cada ruta.

---

## FASE 3: Frontend (React + JavaScript)

### Tarea 3.1: Configuración Inicial de React y Enrutamiento por Roles
- **Identificador:** `FE-01`
- **Descripción:** Inicializar la aplicación React (con Vite y JavaScript), configurar React Router para navegación protegida y servicio Axios para conectar con la API REST.
- **Archivos que deberán crearse o modificarse:**
  - `frontend/package.json` (Nuevo)
  - `frontend/src/App.jsx` (Nuevo)
  - `frontend/src/services/api.js` (Nuevo)
  - `frontend/src/components/ProtectedRoute.jsx` (Nuevo)
- **Dependencias con otras tareas:** `BE-02`.
- **Resultado esperado:** App React estructurada y lista para autenticación y consumo de API.
- **Criterios para considerar terminada la tarea:** Aplicación corriendo en desarrollo (`npm run dev`) con redirección por autenticación.
- **Pruebas que deberán realizarse:** Navegación entre rutas públicas y privadas.

### Tarea 3.2: Vistas de Autenticación, Dashboards y Módulos Operativos
- **Identificador:** `FE-02`
- **Descripción:** Desarrollar la vista de Login, los paneles personalizados para cada rol (Alumno, Docente, Encargado, Administrador) y las interfaces de Catálogo, Solicitudes y Ventanilla.
- **Archivos que deberán crearse o modificarse:**
  - `frontend/src/pages/Login.jsx` (Nuevo)
  - `frontend/src/pages/Dashboard.jsx` (Nuevo)
  - `frontend/src/pages/CatalogView.jsx` (Nuevo)
  - `frontend/src/pages/RequestsView.jsx` (Nuevo)
  - `frontend/src/pages/WindowView.jsx` (Nuevo)
- **Dependencias con otras tareas:** `FE-01`, `BE-03`.
- **Resultado esperado:** Interfaz web completa y funcional conectada al backend.
- **Criterios para considerar terminada la tarea:** El usuario puede iniciar sesión, visualizar su dashboard correspondiente y operar el sistema (solicitar, autorizar, entregar con pruebas previas y devolver).
- **Pruebas que deberán realizarse:** Pruebas E2E manuales de los flujos de usuario en el navegador.

---

## FASE 4: Integración y Validación del Sistema

### Tarea 4.1: Pruebas End-to-End y Ajustes de Integración
- **Identificador:** `INT-01`
- **Descripción:** Conectar el frontend completo con el backend en ejecución local y MySQL, validando el funcionamiento general del sistema.
- **Archivos que deberán crearse o modificarse:**
  - Ajustes de configuración de CORS y variables de entorno en frontend y backend.
- **Dependencias con otras tareas:** Todas las tareas anteriores (`DB-01` hasta `FE-02`).
- **Resultado esperado:** Sistema **LabControl** funcionando de extremo a extremo sin errores.
- **Criterios para considerar terminada la tarea:** Flujo completo operativo (Login -> Solicitud -> Autorización -> Ventanilla con pruebas previas -> Devolución) validado en entorno real local.
- **Pruebas que deberán realizarse:** Ejecución de casos de prueba integrales para todos los actores.

