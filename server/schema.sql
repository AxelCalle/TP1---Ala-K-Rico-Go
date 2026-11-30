-- =============================================================================
-- SCHEMA COMPLETO: Ala K' Rico GO
-- Ejecutar sobre ALAKRICO_GO_DB
-- Seguro de re-ejecutar (IF NOT EXISTS en cada tabla)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. ROLES
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Roles')
CREATE TABLE AKR_Roles (
    Id_Role         SMALLINT        PRIMARY KEY,
    Nombre_Role     NVARCHAR(50)    NOT NULL,
    Descripcion_Role NVARCHAR(200)  NULL,
    Activo_Role     BIT             NOT NULL DEFAULT 1,
    Creacion_Role   DATETIME        NOT NULL DEFAULT GETDATE()
);

-- ---------------------------------------------------------------------------
-- 2. FUNCIONES POR ROL
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Funciones')
CREATE TABLE AKR_Funciones (
    Id_Funcion      INT             IDENTITY(1,1) PRIMARY KEY,
    Id_Role         SMALLINT        NOT NULL REFERENCES AKR_Roles(Id_Role),
    Modulo          NVARCHAR(60)    NOT NULL,
    Activo_Funcion  BIT             NOT NULL DEFAULT 1
);

-- ---------------------------------------------------------------------------
-- 3. USUARIOS
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Usuarios')
CREATE TABLE AKR_Usuarios (
    Id_Usuario          INT             IDENTITY(1,1) PRIMARY KEY,
    Id_Roles            SMALLINT        NOT NULL REFERENCES AKR_Roles(Id_Role),
    Nombre_Usuario      NVARCHAR(100)   NOT NULL,
    Apellido_Usuario    NVARCHAR(100)   NOT NULL DEFAULT '',
    Email_Usuario       NVARCHAR(150)   NOT NULL UNIQUE,
    Contraseña_Usuario  NVARCHAR(250)   NOT NULL,
    DNI_Usuario         NVARCHAR(9)     NULL,
    Telf_Usuario        NVARCHAR(9)     NULL,
    Activo_Usuario      BIT             NOT NULL DEFAULT 1,
    Creacion_Usuario    DATETIME        NOT NULL DEFAULT GETDATE(),
    Modificacion_Usuario DATETIME       NULL
);

-- ---------------------------------------------------------------------------
-- 4. PEDIDOS
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Pedidos')
CREATE TABLE AKR_Pedidos (
    Id_Pedido           INT             IDENTITY(1,1) PRIMARY KEY,
    Id_Cliente          INT             NULL REFERENCES AKR_Usuarios(Id_Usuario),
    Id_Repartidor       INT             NULL REFERENCES AKR_Usuarios(Id_Usuario),
    Estado              NVARCHAR(20)    NOT NULL DEFAULT 'sin_asignar'
                            CHECK (Estado IN ('sin_asignar','asignado','en_camino','entregado','cancelado')),
    -- Ubicación de recogida (restaurante / sede)
    Lat_Origen          FLOAT           NULL,
    Lng_Origen          FLOAT           NULL,
    -- Ubicación de entrega
    Lat_Destino         FLOAT           NOT NULL,
    Lng_Destino         FLOAT           NOT NULL,
    Direccion_Destino   NVARCHAR(300)   NOT NULL,
    -- Detalle del pedido (JSON serializado)
    Productos           NVARCHAR(MAX)   NULL,
    Total               DECIMAL(10,2)   NULL,
    -- Timestamps de ciclo de vida
    Creacion_Pedido     DATETIME        NOT NULL DEFAULT GETDATE(),
    Asignacion_Pedido   DATETIME        NULL,
    Entrega_Pedido      DATETIME        NULL,
    Cancelacion_Pedido  DATETIME        NULL
);

-- ---------------------------------------------------------------------------
-- 5. UBICACIONES GPS EN TIEMPO REAL (repartidores)
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Ubicaciones')
CREATE TABLE AKR_Ubicaciones (
    Id_Repartidor   INT             PRIMARY KEY REFERENCES AKR_Usuarios(Id_Usuario),
    Lat             FLOAT           NOT NULL,
    Lng             FLOAT           NOT NULL,
    Actualizado     DATETIME        NOT NULL DEFAULT GETDATE()
);

-- ---------------------------------------------------------------------------
-- 5b. RECORRIDO GPS (historial de posiciones del repartidor)
-- ---------------------------------------------------------------------------
-- Un punto por cada posición GPS recibida durante "Navegar con GPS".
-- AKR_Ubicaciones sigue guardando solo la última posición (seguimiento en vivo).
-- Id_Pedido no tiene FK a propósito: es un registro histórico y no debe
-- bloquear los scripts que vacían o renumeran AKR_Pedidos.
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Recorrido')
CREATE TABLE AKR_Recorrido (
    Id_Punto        BIGINT          IDENTITY(1,1) PRIMARY KEY,
    Id_Repartidor   INT             NOT NULL REFERENCES AKR_Usuarios(Id_Usuario),
    Id_Pedido       INT             NULL,
    Lat             FLOAT           NOT NULL,
    Lng             FLOAT           NOT NULL,
    Precision_M     FLOAT           NULL,
    Fecha           DATETIME2(0)    NOT NULL DEFAULT SYSUTCDATETIME()
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AKR_Recorrido_Repartidor_Fecha')
CREATE INDEX IX_AKR_Recorrido_Repartidor_Fecha ON AKR_Recorrido (Id_Repartidor, Fecha);

-- ---------------------------------------------------------------------------
-- 6. NOTIFICACIONES
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Notificaciones')
CREATE TABLE AKR_Notificaciones (
    Id_Notificacion INT             IDENTITY(1,1) PRIMARY KEY,
    Id_Cliente      INT             NOT NULL REFERENCES AKR_Usuarios(Id_Usuario),
    Tipo            NVARCHAR(30)    NOT NULL
                        CHECK (Tipo IN ('pedido_en_camino','entregado','cancelado','asignado','sistema')),
    Mensaje         NVARCHAR(300)   NOT NULL,
    Id_Pedido       INT             NULL REFERENCES AKR_Pedidos(Id_Pedido),
    Leida           BIT             NOT NULL DEFAULT 0,
    Creacion        DATETIME        NOT NULL DEFAULT GETDATE()
);

-- ---------------------------------------------------------------------------
-- 7. INCIDENCIAS DEL REPARTIDOR
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Incidencias')
CREATE TABLE AKR_Incidencias (
    Id_Incidencia   INT             IDENTITY(1,1) PRIMARY KEY,
    Id_Pedido       INT             NOT NULL REFERENCES AKR_Pedidos(Id_Pedido),
    Id_Repartidor   INT             NOT NULL REFERENCES AKR_Usuarios(Id_Usuario),
    Tipo            NVARCHAR(80)    NOT NULL,
    Detalle         NVARCHAR(500)   NULL,
    Creacion        DATETIME        NOT NULL DEFAULT GETDATE()
);

-- ---------------------------------------------------------------------------
-- 8. CACHÉ DE GEOCODIFICACIÓN
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Geocache')
CREATE TABLE AKR_Geocache (
    Id_Cache        INT             IDENTITY(1,1) PRIMARY KEY,
    Query_Hash      NVARCHAR(64)    NOT NULL UNIQUE,
    Query_Original  NVARCHAR(300)   NOT NULL,
    Lat             FLOAT           NOT NULL,
    Lng             FLOAT           NOT NULL,
    Resultado       NVARCHAR(MAX)   NULL,
    Creacion        DATETIME        NOT NULL DEFAULT GETDATE(),
    Expiracion      DATETIME        NOT NULL
);

-- ---------------------------------------------------------------------------
-- 9. LOG DE AUDITORÍA
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Auditoria')
CREATE TABLE AKR_Auditoria (
    Id_Log          INT             IDENTITY(1,1) PRIMARY KEY,
    Id_Usuario      INT             NULL,
    Email_Intento   NVARCHAR(150)   NULL,
    Evento          NVARCHAR(60)    NOT NULL,
    Detalle         NVARCHAR(500)   NULL,
    IP              NVARCHAR(45)    NULL,
    Timestamp       DATETIME        NOT NULL DEFAULT GETDATE()
);

-- ---------------------------------------------------------------------------
-- 10. CONFIGURACIÓN ACO
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_ConfigACO')
CREATE TABLE AKR_ConfigACO (
    Clave   NVARCHAR(30)    PRIMARY KEY,
    Valor   FLOAT           NOT NULL
);

-- Valores por defecto del ACO (los validados en el piloto)
IF NOT EXISTS (SELECT 1 FROM AKR_ConfigACO WHERE Clave = 'alfa')
    INSERT INTO AKR_ConfigACO VALUES ('alfa', 1.0);
IF NOT EXISTS (SELECT 1 FROM AKR_ConfigACO WHERE Clave = 'beta')
    INSERT INTO AKR_ConfigACO VALUES ('beta', 3.5);
IF NOT EXISTS (SELECT 1 FROM AKR_ConfigACO WHERE Clave = 'rho')
    INSERT INTO AKR_ConfigACO VALUES ('rho', 0.25);
IF NOT EXISTS (SELECT 1 FROM AKR_ConfigACO WHERE Clave = 'Q')
    INSERT INTO AKR_ConfigACO VALUES ('Q', 1.0);
IF NOT EXISTS (SELECT 1 FROM AKR_ConfigACO WHERE Clave = 'numAnts')
    INSERT INTO AKR_ConfigACO VALUES ('numAnts', 12);
IF NOT EXISTS (SELECT 1 FROM AKR_ConfigACO WHERE Clave = 'iterations')
    INSERT INTO AKR_ConfigACO VALUES ('iterations', 100);
IF NOT EXISTS (SELECT 1 FROM AKR_ConfigACO WHERE Clave = 'elite')
    INSERT INTO AKR_ConfigACO VALUES ('elite', 5);
IF NOT EXISTS (SELECT 1 FROM AKR_ConfigACO WHERE Clave = 'tauMin')
    INSERT INTO AKR_ConfigACO VALUES ('tauMin', 0.01);

-- ---------------------------------------------------------------------------
-- 11. CALIFICACIONES AUTOMÁTICAS DE REPARTIDOR
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Calificaciones')
CREATE TABLE AKR_Calificaciones (
    Id_Calificacion INT          IDENTITY(1,1) PRIMARY KEY,
    Id_Pedido       INT          NOT NULL UNIQUE REFERENCES AKR_Pedidos(Id_Pedido),
    Id_Repartidor   INT          NOT NULL REFERENCES AKR_Usuarios(Id_Usuario),
    Puntuacion      TINYINT      NOT NULL CHECK (Puntuacion BETWEEN 1 AND 5),
    Detalle         NVARCHAR(200) NULL,      -- ETA esperado vs real + incidencias
    Creacion        DATETIME     NOT NULL DEFAULT GETDATE()
);

-- ---------------------------------------------------------------------------
-- 12. ALERTAS PARA ADMINISTRADOR
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Alertas_Admin')
CREATE TABLE AKR_Alertas_Admin (
    Id_Alerta   INT           IDENTITY(1,1) PRIMARY KEY,
    Tipo        NVARCHAR(60)  NOT NULL,
    Mensaje     NVARCHAR(500) NOT NULL,
    Datos       NVARCHAR(MAX) NULL,          -- JSON con contexto adicional
    Leida       BIT           NOT NULL DEFAULT 0,
    Creacion    DATETIME      NOT NULL DEFAULT GETDATE()
);

-- =============================================================================
-- SEMILLA: Roles y usuario administrador
-- =============================================================================

IF NOT EXISTS (SELECT 1 FROM AKR_Roles WHERE Id_Role = 1)
    INSERT INTO AKR_Roles (Id_Role, Nombre_Role, Descripcion_Role, Activo_Role, Creacion_Role) VALUES (1, 'Administrador', 'Acceso total al sistema', 1, GETDATE());
IF NOT EXISTS (SELECT 1 FROM AKR_Roles WHERE Id_Role = 2)
    INSERT INTO AKR_Roles (Id_Role, Nombre_Role, Descripcion_Role, Activo_Role, Creacion_Role) VALUES (2, 'Repartidor', 'Portal de rutas y entregas', 1, GETDATE());
IF NOT EXISTS (SELECT 1 FROM AKR_Roles WHERE Id_Role = 3)
    INSERT INTO AKR_Roles (Id_Role, Nombre_Role, Descripcion_Role, Activo_Role, Creacion_Role) VALUES (3, 'Cliente', 'Seguimiento de pedidos y perfil', 1, GETDATE());

IF NOT EXISTS (SELECT 1 FROM AKR_Funciones WHERE Id_Role = 1 AND Modulo = 'Pedidos')
    INSERT INTO AKR_Funciones (Id_Role, Modulo) VALUES (1, 'Pedidos');
IF NOT EXISTS (SELECT 1 FROM AKR_Funciones WHERE Id_Role = 1 AND Modulo = 'Repartidores')
    INSERT INTO AKR_Funciones (Id_Role, Modulo) VALUES (1, 'Repartidores');
IF NOT EXISTS (SELECT 1 FROM AKR_Funciones WHERE Id_Role = 1 AND Modulo = 'Reportes')
    INSERT INTO AKR_Funciones (Id_Role, Modulo) VALUES (1, 'Reportes');
IF NOT EXISTS (SELECT 1 FROM AKR_Funciones WHERE Id_Role = 1 AND Modulo = 'Configuracion')
    INSERT INTO AKR_Funciones (Id_Role, Modulo) VALUES (1, 'Configuracion');
IF NOT EXISTS (SELECT 1 FROM AKR_Funciones WHERE Id_Role = 2 AND Modulo = 'Rutas')
    INSERT INTO AKR_Funciones (Id_Role, Modulo) VALUES (2, 'Rutas');
IF NOT EXISTS (SELECT 1 FROM AKR_Funciones WHERE Id_Role = 2 AND Modulo = 'Pedidos_Asignados')
    INSERT INTO AKR_Funciones (Id_Role, Modulo) VALUES (2, 'Pedidos_Asignados');
IF NOT EXISTS (SELECT 1 FROM AKR_Funciones WHERE Id_Role = 3 AND Modulo = 'Seguimiento')
    INSERT INTO AKR_Funciones (Id_Role, Modulo) VALUES (3, 'Seguimiento');
IF NOT EXISTS (SELECT 1 FROM AKR_Funciones WHERE Id_Role = 3 AND Modulo = 'Historial_Pedidos')
    INSERT INTO AKR_Funciones (Id_Role, Modulo) VALUES (3, 'Historial_Pedidos');

-- ---------------------------------------------------------------------------
-- 13. CONFIGURACIÓN DEL NEGOCIO (una fila: cada pyme tiene su propia instalación)
-- Ubicación del local (origen de las rutas ACO), dirección y radio de cobertura.
-- Editable solo por el administrador (PUT /api/config/negocio).
-- ---------------------------------------------------------------------------
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_ConfigNegocio')
CREATE TABLE AKR_ConfigNegocio (
    Id              TINYINT         NOT NULL PRIMARY KEY CHECK (Id = 1),
    Nombre_Local    NVARCHAR(100)   NOT NULL,
    Direccion       NVARCHAR(300)   NOT NULL,
    Lat             FLOAT           NOT NULL CHECK (Lat BETWEEN -90 AND 90),
    Lng             FLOAT           NOT NULL CHECK (Lng BETWEEN -180 AND 180),
    Radio_Km        FLOAT           NOT NULL CHECK (Radio_Km > 0 AND Radio_Km <= 50),
    Telefono        NVARCHAR(20)    NULL,
    Modificacion    DATETIME2(0)    NOT NULL DEFAULT SYSUTCDATETIME()
);

-- Teléfono del local (botón "Llamar al restaurante"); para bases creadas antes de este campo
IF COL_LENGTH('AKR_ConfigNegocio', 'Telefono') IS NULL
    ALTER TABLE AKR_ConfigNegocio ADD Telefono NVARCHAR(20) NULL;

-- Valores con los que operaba el sistema (Ala K' Rico GO, San Martín de Porres)
IF NOT EXISTS (SELECT 1 FROM AKR_ConfigNegocio WHERE Id = 1)
    INSERT INTO AKR_ConfigNegocio (Id, Nombre_Local, Direccion, Lat, Lng, Radio_Km)
    VALUES (1, N'Ala K'' Rico GO', N'Jr. Áncash 3855, San Martín de Porres 15101 Lima Perú', -12.0278455, -77.0895871, 3);

-- Índice para consultar el recorrido de un pedido (GET /api/pedidos/:id/recorrido)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AKR_Recorrido_Pedido')
CREATE INDEX IX_AKR_Recorrido_Pedido ON AKR_Recorrido (Id_Pedido, Fecha);
