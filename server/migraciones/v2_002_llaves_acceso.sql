-- ===========================================================================
-- AntEats — Migración: llaves de acceso (passkeys / WebAuthn)
--
-- Cada fila es una llave de acceso de un usuario: Face ID / Touch ID en iPhone
-- o Mac, huella o rostro en Android, Windows Hello, o una llave física.
-- Se guarda solo la CLAVE PÚBLICA: la huella o la cara nunca salen del equipo.
--
-- Funciona sola (base de una empresa, como ANTEATS_PRUEBAS). Si ya se aplicó
-- v2_001_multiempresa, además agrega Id_Empresa y el aislamiento por empresa.
-- Idempotente.
-- ===========================================================================

-- bloque: tabla
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_LlavesAcceso')
CREATE TABLE AKR_LlavesAcceso (
    Id_Llave        INT             IDENTITY(1,1) PRIMARY KEY,
    Id_Usuario      INT             NOT NULL REFERENCES AKR_Usuarios(Id_Usuario) ON DELETE CASCADE,
    -- Identificador de la credencial (base64url) que envía el navegador al ingresar
    Credencial_Id   NVARCHAR(512)   NOT NULL,
    Clave_Publica   VARBINARY(1024) NOT NULL,
    Contador        BIGINT          NOT NULL DEFAULT 0,
    -- internal, hybrid (QR con el celular), usb, nfc, ble — separados por coma
    Transportes     NVARCHAR(100)   NULL,
    -- Nombre que ve el usuario: "iPhone de Axel", "Windows Hello"
    Nombre          NVARCHAR(100)   NOT NULL,
    -- true: sincronizada en la nube (iCloud / Google); false: atada a un equipo
    Respaldada      BIT             NOT NULL DEFAULT 0,
    Creacion        DATETIME2(0)    NOT NULL DEFAULT SYSUTCDATETIME(),
    Ultimo_Uso      DATETIME2(0)    NULL
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_AKR_LlavesAcceso_Credencial')
CREATE UNIQUE INDEX UX_AKR_LlavesAcceso_Credencial ON AKR_LlavesAcceso (Credencial_Id);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AKR_LlavesAcceso_Usuario')
CREATE INDEX IX_AKR_LlavesAcceso_Usuario ON AKR_LlavesAcceso (Id_Usuario);

-- bloque: multiempresa (solo si la base ya es multiempresa)
IF OBJECT_ID('AKR_Empresas') IS NOT NULL AND COL_LENGTH('AKR_LlavesAcceso', 'Id_Empresa') IS NULL
BEGIN
    EXEC (N'ALTER TABLE AKR_LlavesAcceso ADD Id_Empresa INT NULL
              CONSTRAINT DF_AKR_LlavesAcceso_Empresa DEFAULT CAST(SESSION_CONTEXT(N''Id_Empresa'') AS INT)
              CONSTRAINT FK_AKR_LlavesAcceso_Empresa REFERENCES AKR_Empresas(Id_Empresa)');
    EXEC (N'UPDATE l SET Id_Empresa = u.Id_Empresa FROM AKR_LlavesAcceso l
            JOIN AKR_Usuarios u ON u.Id_Usuario = l.Id_Usuario WHERE l.Id_Empresa IS NULL');
END

IF EXISTS (SELECT 1 FROM sys.security_policies WHERE name = 'politica_empresa')
   AND NOT EXISTS (SELECT 1 FROM sys.security_predicates WHERE target_object_id = OBJECT_ID('dbo.AKR_LlavesAcceso'))
EXEC (N'ALTER SECURITY POLICY seguridad.politica_empresa
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_LlavesAcceso,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_LlavesAcceso AFTER INSERT,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_LlavesAcceso AFTER UPDATE');
