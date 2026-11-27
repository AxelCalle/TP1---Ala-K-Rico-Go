-- ===========================================================================
-- AntEats v2 — Migración 002: llaves de acceso (passkeys / WebAuthn)
--
-- Cada fila es una llave de acceso de un usuario: Face ID / Touch ID en iPhone
-- o Mac, huella o rostro en Android, Windows Hello, o una llave física.
-- Se guarda solo la CLAVE PÚBLICA: la huella o la cara nunca salen del equipo.
-- Requiere v2_001 (empresas y RLS). Idempotente.
-- ===========================================================================

-- bloque: tabla
IF NOT EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_NAME = 'AKR_LlavesAcceso')
CREATE TABLE AKR_LlavesAcceso (
    Id_Llave        INT             IDENTITY(1,1) PRIMARY KEY,
    Id_Empresa      INT             NULL REFERENCES AKR_Empresas(Id_Empresa)
                        DEFAULT CAST(SESSION_CONTEXT(N'Id_Empresa') AS INT),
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

-- bloque: aislamiento por empresa (misma regla que el resto de tablas)
IF NOT EXISTS (
    SELECT 1 FROM sys.security_predicates sp
    WHERE sp.target_object_id = OBJECT_ID('dbo.AKR_LlavesAcceso'))
EXEC (N'ALTER SECURITY POLICY seguridad.politica_empresa
    ADD FILTER PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_LlavesAcceso,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_LlavesAcceso AFTER INSERT,
    ADD BLOCK  PREDICATE seguridad.fn_empresa(Id_Empresa) ON dbo.AKR_LlavesAcceso AFTER UPDATE');
