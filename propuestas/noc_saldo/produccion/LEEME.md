# Migraciones aplicadas en PRODUCCIÓN el 30/11/2026 que no estaban en `main`
Texto leído del registro de Supabase (`supabase_migrations.schema_migrations`, solo lectura). Se guardan para reproducir producción en las pruebas locales.
- **`20261130185417`:** crea `noc_verified_order_balance`, `noc_order_due` y `noc_check_publication`, y las engancha en `publish_route`, `dispatch_external_route` y `publish_route_revision`.
- **`20261130195336`** (importe manual verificado): queda reemplazada por la `200450`, así que no hace falta para reproducir el estado vigente.
- **`20261130200450`:** contingencia. `noc_check_publication` queda **vacía**: el servidor no controla el piso.
- **`20261130183157`:** ingesta de `_com_apply_row`; no interviene en la publicación.
