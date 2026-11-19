-- ===========================================================================
-- Migración 004 — Índice del recorrido por pedido (AKR_Recorrido.Id_Pedido)
-- Idempotente. Sin este índice el endpoint funciona igual, pero más lento
-- cuando la tabla tiene muchos puntos.
-- ===========================================================================

-- Índice para consultar el recorrido de un pedido (GET /api/pedidos/:id/recorrido)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_AKR_Recorrido_Pedido')
CREATE INDEX IX_AKR_Recorrido_Pedido ON AKR_Recorrido (Id_Pedido, Fecha);
