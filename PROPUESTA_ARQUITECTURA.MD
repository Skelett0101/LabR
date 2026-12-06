# Propuesta de Arquitectura del Sistema - LabControl (UniHelp)

Como arquitecto de software, he evaluado las necesidades del proyecto **LabControl** (UniHelp), tomando en cuenta los requerimientos funcionales, no funcionales, reglas de negocio y el perfil del equipo de desarrollo (estudiantes con tiempo limitado).

A continuación se presentan tres alternativas arquitectónicas evaluadas para el desarrollo del sistema.

---

## 1. Alternativa 1: Arquitectura Monolítica Modular

### Funcionamiento general
Todo el sistema se despliega como una única unidad de software. Internamente, el código está estrictamente dividido en módulos independientes y bien acoplados (Autenticación, Inventario, Solicitudes, Ventanilla, Reportes). Cada módulo encapsula su lógica y acceso a datos, interactuando mediante interfaces internas sin latencia de red.

### Componentes principales
- **Capa de Presentación (Frontend):** Interfaz web integrada o consumida mediante API.
- **Núcleo Monolítico (Backend):** Servidor único que agrupa los paquetes de negocio.
- **Capa de Datos:** Una única base de datos relacional compartida, estructurada por esquemas o tablas por módulo.

### Comunicación y Ventajas
- **Comunicación:** In-process (llamadas a métodos directas / inyección de dependencias).
- **Ventajas:** Fácil de desarrollar, desplegar y probar localmente; transacciones ACID sencillas.
- **Desventajas:** Una falla crítica en un módulo afecta a todo el monolito; escalabilidad limitada al servidor físico.
- **Complejidad:** Baja / Moderada.
- **Crecimiento:** Moderado (permite extraer módulos a futuro).
- **Infraestructura:** Un único servidor web/aplicaciones y una base de datos relacional (ej. PostgreSQL / MySQL).

---

## 2. Alternativa 2: Arquitectura Cliente-Servidor Organizada por Capas (N-Tier)

### Funcionamiento general
La aplicación se divide horizontalmente en capas lógicas: Presentación (UI), Lógica de Negocio (Servicios) y Acceso a Datos (DAOs / ORM). El cliente se comunica con el backend a través de una API RESTful.

### Componentes principales y Características
- **Componentes:** Cliente Web, API Backend (Controladores/Servicios), Base de Datos Relacional.
- **Comunicación:** HTTP / REST (JSON).
- **Ventajas:** Clara separación de incumbencias frontend/backend; estándar de la industria.
- **Desventajas:** Tiende a acoplarse fuertemente si no se modulariza verticalmente; mayor cantidad de código boilerplate.
- **Complejidad:** Moderada.
- **Crecimiento:** Alto en interfaz, moderado en backend.
- **Infraestructura:** Dos entornos (Frontend estático + Backend de aplicación) y base de datos relacional.

---

## 3. Alternativa 3: Arquitectura Basada en Microservicios

### Funcionamiento general
El sistema se descompone en servicios autónomos e independientes (Inventario, Préstamos, Autenticación), cada uno con su propia base de datos y desplegados como contenedores separados.

### Componentes principales y Características
- **Componentes:** API Gateway, Microservicios independientes, Bases de datos distribuidas.
- **Comunicación:** HTTP / REST / gRPC y mensajería asíncrona.
- **Ventajas:** Alta escalabilidad y aislamiento de fallos.
- **Desventajas:** Complejidad operacional masiva (Docker, Kubernetes, transacciones distribuidas), sobrecarga innecesaria para un proyecto académico.
- **Complejidad:** Muy Alta.
- **Crecimiento:** Muy alto.
- **Infraestructura:** Orquestador de contenedores, múltiples bases de datos y balanceadores de carga.

---

## 4. Diagrama de Arquitectura (Mermaid)

```mermaid
graph TD
    subgraph Cliente [Capa de Cliente]
        UI[Interfaz Web Responsive]
    end

    subgraph Servidor [Servidor Único - Monolito Modular]
        API[Controladores API / Endpoints HTTP]
        
        subgraph Modulos [Módulos de Negocio Encapsulados]
            M_Auth[Módulo de Autenticación y Roles]
            M_Cat[Módulo de Catálogo e Inventario]
            M_Sol[Módulo de Solicitudes y Autorizaciones]
            M_Ven[Módulo de Ventanilla y Pruebas Previas]
            M_Inc[Módulo de Incidencias y Daños]
        end
        
        ORM[Capa de Persistencia / ORM]
    end

    subgraph BaseDeDatos [Capa de Datos]
        DB[(Base de Datos Relacional)]
    end

    UI -->|HTTP / JSON| API
    API --> M_Auth
    API --> M_Cat
    API --> M_Sol
    API --> M_Ven
    API --> M_Inc
    
    M_Auth --> ORM
    M_Cat --> ORM
    M_Sol --> ORM
    M_Ven --> ORM
    M_Inc --> ORM
    
    ORM -->|SQL| DB
```

---

## 5. Recomendación de Arquitectura

Considerando que somos un **equipo de estudiantes** y contamos con **tiempo limitado** para desarrollar el proyecto **LabControl** (UniHelp), **la arquitectura recomendada es la Arquitectura Monolítica Modular**.

### Justificación:
1. **Velocidad y Curva de Aprendizaje:** Permite concentrarse en las reglas de negocio (inventario, solicitudes, autorizaciones docentes, pruebas previas de hardware/software en ventanilla) sin la complejidad de infraestructura distribuida.
2. **Simplicidad de Despliegue:** Se despliega fácilmente en un solo servidor o plataforma cloud (Render, Railway, Fly.io).
3. **Mantenibilidad:** Facilita dividir módulos entre los integrantes del equipo y mantener un código ordenado.
