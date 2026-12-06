# LabControl (UniHelp) — Préstamos de equipos de laboratorio

Aplicación web para administrar el inventario y los préstamos de equipos de los laboratorios universitarios.
Cubre los cuatro actores del proyecto: **Alumno**, **Docente**, **Encargado de laboratorio** y **Administrador**.

- **Backend:** Node.js + Express (MVC) + MySQL 8 + JWT + bcryptjs.
- **Vistas de prueba:** HTML/CSS/JS servidas por Express (`/login`, `/alumno`, `/docente`, `/encargado`).
- **Pruebas:** scripts de integración en `backend/scripts/` (`npm run test:alumno`, `test:docente`, `test:encargado`).
- **Frontend React:** pendiente (`FE-01` / `FE-02` en `PLAN_DESARROLLO.md`).

## Estructura del repositorio

```
LabR/
├─ backend/
│  ├─ .env.example          # Plantilla de configuración (copiar a .env)
│  ├─ package.json
│  ├─ server.js             # Punto de entrada
│  ├─ scripts/              # initDb.js, updateDemoPasswords.js y pruebas de integración
│  └─ src/
│     ├─ app.js             # Configuración de Express y rutas
│     ├─ config/db.js       # Pool de conexiones MySQL
│     ├─ controllers/       # auth, equipment, request, ventanilla, reportes...
│     ├─ middlewares/       # verificarToken / verificarRoles
│     ├─ models/            # Consultas SQL
│     ├─ routes/            # /api/auth, /api/equipos, /api/solicitudes, /api/ventanilla, /api/admin
│     └─ views/             # login.html, alumno.html, docente.html, encargado.html, admin.html
├─ database/
│  ├─ schema.sql            # Definición de tablas
│  └─ seed.sql              # Datos demo
├─ *.md                     # Documentación del proyecto
└─ .gitignore
```

## Requisitos

| Herramienta | Versión |
|-------------|---------|
| Node.js | 18 o superior |
| npm | 9 o superior |
| MySQL | 8.x (servicio local en el puerto 3306) |

## Puesta en marcha (primera vez)

### 1. Clonar el repositorio

```powershell
git clone <URL-del-repositorio>
cd LabR
```

### 2. Instalar dependencias

```powershell
cd backend
npm install
```

### 3. Configurar las variables de entorno

```powershell
Copy-Item .env.example .env
```

Editar `backend/.env` con las credenciales de tu MySQL:

```
PORT=5000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=tu_contraseña_mysql
DB_NAME=labcontrol_db
JWT_SECRET=cambia_este_secreto_en_produccion
```

> `.env` está incluido en `.gitignore`: **nunca** se sube al repositorio. Cada persona que clone el proyecto debe crear el suyo a partir de `.env.example`.

### 4. Crear la base de datos y aplicar migraciones

```powershell
npm run db:init
```

Este comando crea la base `labcontrol_db`, las tablas de `database/schema.sql`, aplica las migraciones idempotentes (por ejemplo `usuarios.activo`) y carga `database/seed.sql` **solo si** la tabla `usuarios` está vacía.

### 5. Arrancar el servidor

```powershell
npm start        # servidor local
npm run dev      # con recarga automática (Node 18+ --watch)
```

### 6. Abrir la aplicación

```
http://localhost:5000/login
```

## Paneles disponibles

| URL | Módulo | Rol requerido |
|-----|--------|---------------|
| `/login` | Inicio de sesión | público |
| `/alumno` | Catálogo y solicitudes del alumno | `ROLE_STUDENT` (admin también) |
| `/docente` | Autorización de solicitudes y solicitudes de cátedra | `ROLE_TEACHER` (admin también) |
| `/encargado` | Ventanilla: check-out / check-in, préstamos directos, daños | `ROLE_LAB_ASSISTANT` / `ROLE_ADMIN` |
| `/admin` | Usuarios, inventario, categorías y reportes globales | `ROLE_ADMIN` *(en construcción)* |

Los paneles guardan el JWT en `localStorage` (`labcontrol_token`, `labcontrol_usuario`) y bloquean el acceso cuando el rol no corresponde.

## Credenciales de prueba

| Rol | Correo | Contraseña |
|-----|--------|------------|
| Administrador | `admin@labcontrol.com` | `admin123` |
| Encargado | `encargado@labcontrol.com` | `encargado123` |
| Docente | `docente@labcontrol.com` | `docente123` |
| Alumno | `alumno@labcontrol.com` | `alumno123` |

Detalle completo en [`crenidcles.md`](crenidcles.md). Las contraseñas están cifradas con bcrypt en la base de datos; para restaurarlas en una base existente: `npm run db:passwords`.

## API REST (resumen)

| Grupo | Prefijo | Descripción |
|-------|---------|-------------|
| Autenticación | `/api/auth` | `POST /login`, `GET /perfil` (JWT) |
| Catálogo | `/api/equipos` | `GET /`, `GET /categorias`, `GET /:id` |
| Solicitudes | `/api/solicitudes` | Crear, listar, detalle, autorizar/rechazar, cancelar |
| Ventanilla | `/api/ventanilla` | `pendientes`, `activos`, `movimientos`, `prestamos-directos`, `:id/checkout`, `:id/checkin` |
| Administración | `/api/admin` | Usuarios, inventario, categorías y reportes *(en construcción)* |
| Salud | `/api/health` | Verificación del servicio |

Todas las rutas (excepto `/api/auth/login` y `/api/health`) exigen `Authorization: Bearer <token>`.

## Pruebas de integración

Requieren **MySQL activo**, la base inicializada (`npm run db:init`) y el **servidor corriendo** (`npm start`) en otra terminal.

```powershell
cd backend
npm run test:alumno      # catálogo y solicitudes del alumno
npm run test:docente     # autorización y solicitudes de cátedra
npm run test:encargado   # ventanilla: check-out, check-in, daños y préstamos directos
```

Cada suite imprime `[OK]` / `[FALLO]` por caso y termina con `=== Resultado: N aprobadas, M fallidas ===`. Los datos creados se eliminan al final y el inventario se restaura.

> `test:docente` necesita al menos 3 equipos libres; si quedan solicitudes demo en `Autorizada` consumiendo inventario, el script lo reporta con el detalle.

## Estado del proyecto

| Módulo | Estado | Documento |
|--------|--------|-----------|
| Base de datos y autenticación | ✅ Completado | `database/schema.sql`, `backend/src/controllers/authController.js` |
| Alumno | ✅ Completado | `MODULO_ALUMNO.md` |
| Docente | ✅ Completado | `MODULO_DOCENTE.md` |
| Encargado (ventanilla) | ✅ Completado | `MODULO_ENCARGADO.md` |
| **Administrador** | 🚧 En progreso (modelos y validaciones base listos) | `ESTADO_MODULO_ADMIN.md` |
| Frontend React | ⏳ Pendiente | `PLAN_DESARROLLO.md` |

### Avance del módulo Administrador

- **Hecho:** columna `usuarios.activo` + migración, login que bloquea usuarios inactivos, `UsuarioModel` con CRUD completo, `EquipoModel` con inventario y CRUD de categorías, búsqueda de prestatarios solo activos.
- **Falta:** `ReporteModel`, controladores (`adminUsuariosController`, `adminInventarioController`, `reporteController`), rutas `adminRoutes.js`, montaje en `app.js`, vista `/admin`, pruebas `test:admin` y `MODULO_ADMIN.md`.

El detalle de cada tarea, el contrato de endpoints y las decisiones de diseño están en [`ESTADO_MODULO_ADMIN.md`](ESTADO_MODULO_ADMIN.md).

## Publicar el proyecto en GitHub y compartirlo

El repositorio ya incluye `.gitignore`, por lo que **no** se suben `node_modules`, el archivo `.env`, logs ni archivos del sistema/editor.

### 1. Inicializar el repositorio (solo la primera vez)

```powershell
git init -b main
git add .
git commit -m "LabControl: módulos alumno, docente, encargado y avance de administrador"
```

Verificar que `.env` y `node_modules` no estén incluidos:

```powershell
git status --short
```

### 2. Crear el repositorio remoto

En GitHub: **New repository** → nombre (por ejemplo `labcontrol`) → visibilidad **Private** (recomendado, contiene credenciales demo) → **no** marcar “Add a README”.

```powershell
git remote add origin https://github.com/<usuario>/labcontrol.git
git push -u origin main
```

### 3. Compartir con otras personas

- **Repo privado:** *Settings → Collaborators → Add people* e invitar por usuario de GitHub.
- **Repo público:** cualquiera puede clonarlo; recuerda que las contraseñas demo quedan visibles (cámbialas antes de publicar).
- Quien clone debe repetir los pasos 2 a 5 de la puesta en marcha (`npm install`, crear `.env`, `npm run db:init`, `npm start`), porque `.env` y `node_modules` no viajan en el repositorio.

### 4. Flujo diario

```powershell
git pull                      # traer cambios
git add .
git commit -m "Descripción breve del cambio"
git push
```

### 5. Qué NO se sube (ya cubierto por `.gitignore`)

| Ruta | Motivo |
|------|--------|
| `backend/node_modules/` | Dependencias (se regeneran con `npm install`) |
| `backend/.env` | Credenciales de MySQL y `JWT_SECRET` |
| `*.log`, `*.pid` | Logs y archivos temporales de ejecución |
| `.vscode/`, `.idea/`, `Thumbs.db`, `.DS_Store` | Configuración local y archivos del sistema |
| `coverage/`, `dist/`, `build/` | Artefactos de pruebas y compilación |

## Notas de seguridad

1. Las credenciales demo son solo para desarrollo académico; cámbialas antes de cualquier despliegue.
2. Usa un `JWT_SECRET` largo y privado, distinto en cada entorno.
3. No uses el usuario `root` de MySQL en producción.
4. Los botones de “cuentas de prueba” del login deben retirarse en producción.
5. El frontend React reemplazará estas vistas HTML de prueba y consumirá los mismos endpoints `/api`.

