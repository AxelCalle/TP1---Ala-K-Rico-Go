-- ===========================================================================
-- AntEats v2 — Migración 001: plataforma multiempresa
--
-- Convierte una base v1 (schema.sql + migraciones 001–004) en multiempresa:
--   * AKR_Empresas y AKR_Sucursales
--   * Id_Empresa en todas las tablas con datos de una empresa
--   * Los datos existentes pasan a la empresa 1 (Ala K' Rico GO)
--   * Row-Level Security: SQL Server solo entrega y acepta filas de la empresa
--     fijada en SESSION_CONTEXT('Id_Empresa') por el backend en cada consulta
--
-- Idempotente: se puede ejecutar varias veces. Los bloques empiezan con IF o
-- con un comentario "-- bloque", para el troceo de run-schema.
--
-- ⚠ NO EJECUTAR TODAVÍA en ANTEATS_PRUEBAS ni en producción: activa el
-- aislamiento por empresa (RLS) y el backend aún no fija SESSION_CONTEXT en
-- cada consulta (fase 2). Si se ejecuta antes, las consultas no devuelven datos.
-- ===========================================================================

-- bloque: empresas (no lleva RLS: nombre, slug y estado son datos públicos de la marca)
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Empresas')
CREATE TABLE AKR_Empresas (
    Id_Empresa      INT             IDENTITY(1,1) PRIMARY KEY,
    Nombre          NVARCHAR(120)   NOT NULL,
    -- Identificador en la URL: pollosdonpepe.anteats.pe
    Slug            NVARCHAR(40)    NOT NULL UNIQUE
                        CHECK (Slug NOT LIKE '%[^a-z0-9-]%' AND LEN(Slug) BETWEEN 3 AND 40),
    Estado          NVARCHAR(20)    NOT NULL DEFAULT 'activa'
                        CHECK (Estado IN ('activa', 'suspendida', 'baja')),
    Plan_Servicio   NVARCHAR(20)    NOT NULL DEFAULT 'basico',
    Color_Marca     NVARCHAR(9)     NULL,
    Logo_Url        NVARCHAR(400)   NULL,
    Creacion        DATETIME2(0)    NOT NULL DEFAULT SYSUTCDATETIME()
);

IF NOT EXISTS (SELECT 1 FROM AKR_Empresas WHERE Id_Empresa = 1)
BEGIN
    SET IDENTITY_INSERT AKR_Empresas ON;
    INSERT INTO AKR_Empresas (Id_Empresa, Nombre, Slug) VALUES (1, N'Ala K'' Rico GO', N'alakrico');
    SET IDENTITY_INSERT AKR_Empresas OFF;
END

-- bloque: rol de plataforma (personal de AntEats; sus usuarios no pertenecen a ninguna empresa)
IF NOT EXISTS (SELECT 1 FROM AKR_Roles WHERE Id_Role = 4)
    INSERT INTO AKR_Roles (Id_Role, Nombre_Role) VALUES (4, N'Plataforma');

-- bloque: sucursales (reemplazan a AKR_ConfigNegocio: una empresa puede tener varios locales)
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_Sucursales')
CREATE TABLE AKR_Sucursales (
    Id_Sucursal     INT             IDENTITY(1,1) PRIMARY KEY,
    Id_Empresa      INT             NOT NULL REFERENCES AKR_Empresas(Id_Empresa)
                        DEFAULT CAST(SESSION_CONTEXT(N'Id_Empresa') AS INT),
    Nombre_Local    NVARCHAR(100)   NOT NULL,
    Direccion       NVARCHAR(300)   NOT NULL,
    Lat             FLOAT           NOT NULL CHECK (Lat BETWEEN -90 AND 90),
    Lng             FLOAT           NOT NULL CHECK (Lng BETWEEN -180 AND 180),
    Radio_Km        FLOAT           NOT NULL CHECK (Radio_Km > 0 AND Radio_Km <= 50),
    Telefono        NVARCHAR(20)    NULL,
    Principal       BIT             NOT NULL DEFAULT 0,
    Activa          BIT             NOT NULL DEFAULT 1,
    Modificacion    DATETIME2(0)    NOT NULL DEFAULT SYSUTCDATETIME()
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_AKR_Sucursales_Principal')
CREATE UNIQUE INDEX UX_AKR_Sucursales_Principal ON AKR_Sucursales (Id_Empresa) WHERE Principal = 1;

-- La configuración del negocio de la v1 pasa a ser la sucursal principal de la empresa 1
IF NOT EXISTS (SELECT 1 FROM AKR_Sucursales WHERE Id_Empresa = 1)
BEGIN
    IF OBJECT_ID('AKR_ConfigNegocio') IS NOT NULL AND EXISTS (SELECT 1 FROM AKR_ConfigNegocio)
        EXEC(N'INSERT INTO AKR_Sucursales (Id_Empresa, Nombre_Local, Direccion, Lat, Lng, Radio_Km, Telefono, Principal)
               SELECT TOP 1 1, Nombre_Local, Direccion, Lat, Lng, Radio_Km,
                      CASE WHEN COL_LENGTH(''AKR_ConfigNegocio'', ''Telefono'') IS NULL THEN NULL ELSE Telefono END, 1
               FROM AKR_ConfigNegocio');
    ELSE
        INSERT INTO AKR_Sucursales (Id_Empresa, Nombre_Local, Direccion, Lat, Lng, Radio_Km, Principal)
        VALUES (1, N'Ala K'' Rico GO', N'Jr. Áncash 3855, San Martín de Porres 15101 Lima Perú', -12.0278455, -77.0895871, 3, 1);
END

-- ---------------------------------------------------------------------------
-- bloque: Id_Empresa en las tablas con datos de una empresa
-- Las filas existentes pasan a la empresa 1. El DEFAULT toma la empresa de la
-- sesión, así los INSERT del backend no necesitan indicarla.
-- ---------------------------------------------------------------------------
IF OBJECT_ID('tempdb..#TablasEmpresa') IS NOT NULL DROP TABLE #TablasEmpresa;
CREATE TABLE #TablasEmpresa (Tabla SYSNAME PRIMARY KEY, Obligatoria BIT NOT NULL);
INSERT INTO #TablasEmpresa VALUES
    (N'AKR_Usuarios', 0),        -- NULL solo para el personal de plataforma (rol 4)
    (N'AKR_Pedidos', 1),
    (N'AKR_Ubicaciones', 1),
    (N'AKR_Recorrido', 1),
    (N'AKR_Notificaciones', 1),
    (N'AKR_Incidencias', 1),
    (N'AKR_Calificaciones', 1),
    (N'AKR_Alertas_Admin', 1),
    (N'AKR_ConfigACO', 1),
    (N'AKR_Auditoria', 0);       -- NULL: eventos de plataforma o sin empresa identificada

DECLARE @t SYSNAME, @obl BIT, @q NVARCHAR(MAX);
DECLARE c CURSOR LOCAL FAST_FORWARD FOR SELECT Tabla, Obligatoria FROM #TablasEmpresa;
OPEN c;
FETCH NEXT FROM c INTO @t, @obl;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF OBJECT_ID(@t) IS NOT NULL
    BEGIN
        IF COL_LENGTH(@t, 'Id_Empresa') IS NULL
        BEGIN
            SET @q = N'ALTER TABLE ' + QUOTENAME(@t) + N' ADD Id_Empresa INT NULL';
            EXEC (@q);
            -- Usuarios de plataforma (rol 4) quedan sin empresa; todo lo demás es de la empresa 1
            SET @q = N'UPDATE ' + QUOTENAME(@t) + N' SET Id_Empresa = 1 WHERE Id_Empresa IS NULL'
                + CASE WHEN @t = N'AKR_Usuarios' THEN N' AND Id_Roles <> 4' ELSE N'' END;
            EXEC (@q);
            IF @obl = 1
            BEGIN
                SET @q = N'ALTER TABLE ' + QUOTENAME(@t) + N' ALTER COLUMN Id_Empresa INT NOT NULL';
                EXEC (@q);
            END
            SET @q = N'ALTER TABLE ' + QUOTENAME(@t) + N' ADD CONSTRAINT ' + QUOTENAME(N'DF_' + @t + N'_Empresa')
                + N' DEFAULT CAST(SESSION_CONTEXT(N''Id_Empresa'') AS INT) FOR Id_Empresa';
            EXEC (@q);
            SET @q = N'ALTER TABLE ' + QUOTENAME(@t) + N' ADD CONSTRAINT ' + QUOTENAME(N'FK_' + @t + N'_Empresa')
                + N' FOREIGN KEY (Id_Empresa) REFERENCES AKR_Empresas(Id_Empresa)';
            EXEC (@q);
            SET @q = N'CREATE INDEX ' + QUOTENAME(N'IX_' + @t + N'_Empresa') + N' ON ' + QUOTENAME(@t) + N' (Id_Empresa)';
            EXEC (@q);
        END
    END
    FETCH NEXT FROM c INTO @t, @obl;
END
CLOSE c;
DEALLOCATE c;

-- bloque: un usuario sin empresa solo puede ser personal de plataforma
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_AKR_Usuarios_Empresa')
    ALTER TABLE AKR_Usuarios ADD CONSTRAINT CK_AKR_Usuarios_Empresa
        CHECK (Id_Empresa IS NOT NULL OR Id_Roles = 4);

-- bloque: el email es único dentro de cada empresa (antes era único en todo el sistema)
IF EXISTS (SELECT 1 FROM sys.key_constraints kc
           JOIN sys.index_columns ic ON ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id
           JOIN sys.columns col ON col.object_id = ic.object_id AND col.column_id = ic.column_id
           WHERE kc.parent_object_id = OBJECT_ID('AKR_Usuarios') AND kc.type = 'UQ' AND col.name = 'Email_Usuario')
BEGIN
    DECLARE @uq SYSNAME = (SELECT TOP 1 kc.name FROM sys.key_constraints kc
        JOIN sys.index_columns ic ON ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id
        JOIN sys.columns col ON col.object_id = ic.object_id AND col.column_id = ic.column_id
        WHERE kc.parent_object_id = OBJECT_ID('AKR_Usuarios') AND kc.type = 'UQ' AND col.name = 'Email_Usuario');
    DECLARE @dropUq NVARCHAR(400) = N'ALTER TABLE AKR_Usuarios DROP CONSTRAINT ' + QUOTENAME(@uq);
    EXEC (@dropUq);
END

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_AKR_Usuarios_Empresa_Email')
CREATE UNIQUE INDEX UX_AKR_Usuarios_Empresa_Email ON AKR_Usuarios (Id_Empresa, Email_Usuario);

-- bloque: parámetros ACO por empresa (la clave primaria pasa a ser Id_Empresa + Clave)
IF EXISTS (SELECT 1 FROM sys.key_constraints kc
           WHERE kc.parent_object_id = OBJECT_ID('AKR_ConfigACO') AND kc.type = 'PK'
             AND (SELECT COUNT(*) FROM sys.index_columns ic
                  WHERE ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id) = 1)
BEGIN
    DECLARE @pk SYSNAME = (SELECT name FROM sys.key_constraints
                           WHERE parent_object_id = OBJECT_ID('AKR_ConfigACO') AND type = 'PK');
    DECLARE @dropPk NVARCHAR(400) = N'ALTER TABLE AKR_ConfigACO DROP CONSTRAINT ' + QUOTENAME(@pk);
    EXEC (@dropPk);
    ALTER TABLE AKR_ConfigACO ADD CONSTRAINT PK_AKR_ConfigACO PRIMARY KEY (Id_Empresa, Clave);
END

-- bloque: cada pedido sale de una sucursal (los existentes, de la principal de la empresa 1)
IF COL_LENGTH('AKR_Pedidos', 'Id_Sucursal') IS NULL
BEGIN
    ALTER TABLE AKR_Pedidos ADD Id_Sucursal INT NULL REFERENCES AKR_Sucursales(Id_Sucursal);
    EXEC(N'UPDATE p SET Id_Sucursal = s.Id_Sucursal
           FROM AKR_Pedidos p JOIN AKR_Sucursales s ON s.Id_Empresa = p.Id_Empresa AND s.Principal = 1
           WHERE p.Id_Sucursal IS NULL');
END

-- ---------------------------------------------------------------------------
-- bloque: Row-Level Security
-- Filtro (lectura) y bloqueo (escritura): solo filas de la empresa de la sesión.
-- El personal de plataforma (SESSION_CONTEXT 'Plataforma' = 1) ve todas.
-- El backend fija ambos valores desde el JWT al inicio de cada consulta.
-- ---------------------------------------------------------------------------
IF SCHEMA_ID('seguridad') IS NULL EXEC (N'CREATE SCHEMA seguridad');

IF OBJECT_ID('seguridad.fn_empresa') IS NULL
EXEC (N'CREATE FUNCTION seguridad.fn_empresa(@Id_Empresa INT)
RETURNS TABLE WITH SCHEMABINDING
AS RETURN
    SELECT 1 AS permitido
    WHERE @Id_Empresa = CAST(SESSION_CONTEXT(N''Id_Empresa'') AS INT)
       OR CAST(SESSION_CONTEXT(N''Plataforma'') AS BIT) = 1');

-- Auditoría: también acepta eventos sin empresa (p. ej. login fallido de una empresa
-- inexistente), que solo puede leer la plataforma
IF OBJECT_ID('seguridad.fn_auditoria_insertar') IS NULL
EXEC (N'CREATE FUNCTION seguridad.fn_auditoria_insertar(@Id_Empresa INT)
RETURNS TABLE WITH SCHEMABINDING
AS RETURN
    SELECT 1 AS permitido
    WHERE @Id_Empresa IS NULL
       OR @Id_Empresa = CAST(SESSION_CONTEXT(N''Id_Empresa'') AS INT)
       OR CAST(SESSION_CONTEXT(N''Plataforma'') AS BIT) = 1');

IF NOT EXISTS (SELECT 1 FROM sys.security_policies WHERE name = 'politica_empresa')
EXEC (N'CREATE SECURITY POLICY seguridad.politica_empresa
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Usuarios,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Usuarios AFTER INSERT,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Usuarios AFTER UPDATE,
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Pedidos,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Pedidos AFTER INSERT,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Pedidos AFTER UPDATE,
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Sucursales,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Sucursales AFTER INSERT,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Sucursales AFTER UPDATE,
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Ubicaciones,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Ubicaciones AFTER INSERT,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Ubicaciones AFTER UPDATE,
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Recorrido,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Recorrido AFTER INSERT,
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Notificaciones,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Notificaciones AFTER INSERT,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Notificaciones AFTER UPDATE,
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Incidencias,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Incidencias AFTER INSERT,
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Calificaciones,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Calificaciones AFTER INSERT,
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Alertas_Admin,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Alertas_Admin AFTER INSERT,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Alertas_Admin AFTER UPDATE,
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_ConfigACO,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_ConfigACO AFTER INSERT,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_ConfigACO AFTER UPDATE,
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_Auditoria,
    ADD BLOCK  PREDICATE seguridad.fn_auditoria_insertar(Id_Empresa) ON dbo.AKR_Auditoria AFTER INSERT
    WITH (STATE = ON)');
