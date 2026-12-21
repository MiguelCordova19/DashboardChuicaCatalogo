-- Precio mayorista opcional para los productos.
-- La columna `price` existente sigue siendo el precio horizontal (venta al público).
alter table public.products
  add column if not exists wholesale_price numeric(10, 2);

alter table public.products
  drop constraint if exists products_wholesale_price_non_negative;

alter table public.products
  add constraint products_wholesale_price_non_negative
  check (wholesale_price is null or wholesale_price >= 0);

comment on column public.products.price is 'Precio horizontal (venta al público).';
comment on column public.products.wholesale_price is 'Precio mayorista opcional; la app solo lo muestra si el usuario lo solicita.';
