# Propuesta de Stack Tecnológico - LabControl (UniHelp)
*(Arquitectura Base: Cliente-Servidor con API REST Modular)*

Como arquitecto de software, presento la evaluación y actualización del stack tecnológico para el desarrollo del sistema **LabControl (UniHelp)**, ajustado estrictamente a tus preferencias operativas: Frontend en **React**, Backend en **Node.js (JavaScript)**, persistencia en **MySQL**, y prescindiendo de Docker para mantener el proyecto ligero y directo.

---

## 1. Evaluación y Actualización de Tecnologías por Capa

### A. Backend: Node.js con JavaScript (Express)
- **Función:** Servidor de API REST y controlador de la lógica de negocio.
- **Ventajas:** Entorno de ejecución rápido y conocido, desarrollo ágil sin la sobrecarga de tipado estricto de TypeScript, ideal para mantener el proyecto sencillo y directo.
- **Desventajas:** Menor autocompletado y validación estricta en tiempo de compilación.
- **Justificación:** Se selecciona **Node.js con Express y JavaScript** para el backend, garantizando flexibilidad y velocidad de desarrollo de acuerdo con tu experiencia previa.

### B. Persistencia y ORM: MySQL (con Driver nativo / Query Builder o ORM ligero)
- **Función:** Motor de base de datos relacional para almacenar usuarios, inventario, solicitudes, movimientos de ventanilla e incidencias.
- **Ventajas:** Base de datos relacional clásica, ampliamente soportada, excelente para modelar claves foráneas y relaciones entre alumnos, docentes, equipos y préstamos.
- **Justificación:** Se selecciona **MySQL** como motor de persistencia relacional.

### C. Frontend: React (JavaScript)
- **Función:** Interfaz web interactiva (SPA) orientada a componentes.
- **Ventajas:** Permite construir vistas dinámicas separadas por roles (Alumno, Docente, Encargado, Administrador) de forma modular y eficiente.
- **Justificación:** Se selecciona **React** en JavaScript para la interfaz de usuario.

### D. Seguridad: JWT (JSON Web Tokens)
- **Función:** Autenticación y control de acceso basado en roles (*stateless*).
- **Justificación:** Permite asegurar las rutas de la API REST y validar los permisos de cada actor (`ROLE_STUDENT`, `ROLE_TEACHER`, `ROLE_LAB_ASSISTANT`, `ROLE_ADMIN`).

### E. Infraestructura: Sin Docker (Despliegue Nativo / Local)
- **Justificación:** Se prescinde de Docker y Kubernetes. El backend se ejecutará directamente con Node.js (`node server.js` o `nodemon`), el frontend con Vite/React (`npm run dev`), y MySQL se ejecutará de forma nativa en tu equipo (ej. mediante XAMPP, WampServer o MySQL Server local), evitando complicaciones adicionales en la configuración de entornos.

---

## 2. Resumen del Stack Tecnológico (Tabla Final Actualizada)

| Capa / Componente | Tecnología Seleccionada | Función Principal | Justificación Operativa |
| :--- | :--- | :--- | :--- |
| **Backend** | **Node.js con Express (JavaScript)** | Servidor de API REST y lógica de negocio. | Desarrollo ágil y directo sin sobrecarga de tipado estricto. |
| **Persistencia** | **MySQL** | Motor de base de datos relacional. | Almacenamiento estructurado y clásico de inventarios y préstamos. |
| **Frontend** | **React (JavaScript)** | Interfaz de usuario web (SPA). | Componentes dinámicos y reutilizables para los distintos roles. |
| **Seguridad** | **JWT (JSON Web Tokens)** | Autenticación y autorización basada en roles. | Protección de endpoints por roles (`ROLE_*`). |
| **Infraestructura** | **Nativa (Sin Docker)** | Ejecución local de servicios. | Menor curva de configuración y simplicidad en el entorno de desarrollo. |

---

## 3. Integración de las Tecnologías

1. **MySQL:** Base de datos relacional local ejecutada directamente en el equipo.
2. **Backend (Node.js + Express):** Se conecta a MySQL mediante un cliente de base de datos (`mysql2`) o query builder, exponiendo endpoints REST protegidos por middleware de autenticación **JWT**.
3. **Frontend (React):** Aplicación web consumiendo los endpoints REST del backend mediante peticiones HTTP asíncronas (`fetch` o `axios`).
