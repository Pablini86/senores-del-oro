-- Subir 4% cadenas y pulsos (comisión de Stripe) — 2026-11-28
-- Redondeo hacia arriba a la decena: $2,400 -> $2,500, $3,150 -> $3,280
-- Correr UNA sola vez en Supabase > SQL Editor.

-- 1) Respaldo de precios actuales (para poder regresar)
create table if not exists public.precios_respaldo_20261128 as
  select sku, categoria, precio from public.products
  where categoria in ('cadenas','pulsos') and precio is not null;
alter table public.precios_respaldo_20261128 enable row level security;  -- sin políticas: nadie público la ve

-- 2) Subir 4% (sólo si no se ha subido ya)
update public.products p
set precio = ceil(r.precio * 1.04 / 10) * 10
from public.precios_respaldo_20261128 r
where p.sku = r.sku and p.precio = r.precio;

-- 3) Ver resultado
select r.sku, r.precio as antes, p.precio as ahora
from public.precios_respaldo_20261128 r join public.products p using (sku)
order by r.categoria, r.precio;

-- Para REGRESAR a los precios anteriores:
-- update public.products p set precio = r.precio from public.precios_respaldo_20261128 r where p.sku = r.sku;
