-- ═══════════════════════════════════════════════════════════
--  SEÑORES DEL ORO — Switch "Envío gratis" por pieza
--
--  Si el carrito trae AL MENOS UNA pieza con envío gratis, todo el
--  pedido va sin costo de envío. Se prende en Admin → editor de la pieza.
--  Todas empiezan APAGADAS (se cobra envío normal).
--
--  CÓMO CORRERLO: Supabase → SQL Editor → New snippet → pega TODO → Run.
--  Se puede correr varias veces.
-- ═══════════════════════════════════════════════════════════
alter table public.products add column if not exists envio_gratis boolean not null default false;

select count(*) filter (where envio_gratis) as con_envio_gratis, count(*) as piezas from public.products;
