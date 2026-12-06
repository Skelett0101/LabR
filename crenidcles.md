# 🔑 Credenciales de usuarios — LabControl (UniHelp)

Cada usuario de prueba tiene **su propia contraseña individual**. Las contraseñas se almacenan en la base de datos **cifradas con bcrypt** (nunca en texto plano).

## Usuarios del sistema

| Rol | Nombre | Correo (usuario) | Contraseña | Rol en base de datos |
|-----|--------|------------------|------------|----------------------|
| Administrador | Administrador General | `admin@labcontrol.com` | `admin123` | `ROLE_ADMIN` |
| Encargado de laboratorio | Encargado Lab 1 | `encargado@labcontrol.com` | `encargado123` | `ROLE_LAB_ASSISTANT` |
| Docente | Dr. Juan Pérez | `docente@labcontrol.com` | `docente123` | `ROLE_TEACHER` |
| Alumno | Carlos Alumno | `alumno@labcontrol.com` | `alumno123` | `ROLE_STUDENT` |

> En la pantalla de login (`http://localhost:5000/login`) los botones de "Cuentas de prueba" rellenan automáticamente el correo **y la contraseña** de cada rol.

## Roles y responsabilidades

| Rol | Puede hacer |
|-----|-------------|
| `ROLE_ADMIN` | Gestionar usuarios, inventario, categorías, reportes y todo el sistema |
| `ROLE_LAB_ASSISTANT` | Entregar/recibir equipos en ventanilla, verificar hardware y software antes del préstamo, autorizar y registrar préstamos en mostrador |
| `ROLE_TEACHER` | Solicitar préstamos directamente en ventanilla, consultar y autorizar solicitudes de sus alumnos |
| `ROLE_STUDENT` | Solicitar préstamos de equipos, consultar estado de sus solicitudes e historial |

## Credenciales de infraestructura (`.env`)

| Variable | Valor |
|----------|-------|
| `DB_HOST` | `localhost` |
| `DB_USER` | `root` |
| `DB_PASSWORD` | `123456` |
| `DB_NAME` | `labcontrol_db` |
| `PORT` | `5000` |
| `JWT_SECRET` | `labcontrol_secret_jwt_key_2026` |

## Cómo iniciar sesión (API)

```http
POST http://localhost:5000/api/auth/login
Content-Type: application/json

{
  "email": "admin@labcontrol.com",
  "password": "admin123"
}
```

Respuesta correcta (HTTP 200):

```json
{
  "mensaje": "Inicio de sesión exitoso",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "usuario": {
    "id": 1,
    "nombre": "Administrador General",
    "email": "admin@labcontrol.com",
    "rol": "ROLE_ADMIN"
  }
}
```

Credenciales incorrectas → **HTTP 401** con `{ "error": "Credenciales inválidas" }`.

## Restaurar / cambiar las contraseñas

Las contraseñas quedan definidas en `database/seed.sql` (con su hash bcrypt). Para aplicarlas a una base ya existente **sin borrar datos**:

```powershell
cd backend
npm run db:passwords
```

Este comando (`scripts/updateDemoPasswords.js`) vuelve a cifrar y actualizar la contraseña individual de cada uno de los 4 usuarios.

## ⚠️ Nota de seguridad

Estas credenciales son **solo para desarrollo y pruebas académicas**. Antes de cualquier despliegue real hay que:

1. Cambiar todas las contraseñas de los usuarios.
2. Usar un `JWT_SECRET` largo y privado (nunca subir `.env` a un repositorio).
3. Restringir el usuario de MySQL (evitar `root` sin contraseña en producción).
4. Eliminar o proteger los botones de cuentas de prueba de la vista de login.
