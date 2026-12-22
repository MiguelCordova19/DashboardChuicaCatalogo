import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

/** true si .env.local tiene URL y anon key. */
export const isSupabaseConfigured = url.length > 0 && anonKey.length > 0;

/**
 * Cliente de Supabase con la anon key. Solo sirve para leer datos y para
 * iniciar sesión como administrador; las escrituras las permite RLS únicamente
 * con una sesión autenticada.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url, anonKey)
  : null;

export const PRODUCT_BUCKET = 'product-images';
export const BRAND_BUCKET = 'brand-logos';
export const BANNER_BUCKET = 'banner-images';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Sube una imagen al bucket público indicado y devuelve su URL pública. */
export async function uploadImage(bucket: string, file: File, maxMb = 5): Promise<string> {
  if (!supabase) throw new Error('Supabase no está configurado.');

  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Formato no permitido. Usa una imagen JPG, PNG o WebP.');
  }
  if (file.size > maxMb * 1024 * 1024) {
    throw new Error(`La imagen pesa demasiado (máximo ${maxMb} MB). Comprímela e inténtalo de nuevo.`);
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type,
  });
  if (error) throw error;

  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export function errorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  if (error instanceof Error) return error.message;
  return 'Ocurrió un error inesperado.';
}

/** Traduce los errores más comunes de Postgres/Supabase a mensajes claros. */
export function friendlyError(error: unknown): string {
  const raw = errorMessage(error);
  if (/row-level security|permission denied/i.test(raw)) {
    return 'No tienes permiso para hacer este cambio. Inicia sesión de nuevo o revisa las políticas RLS (supabase/schema.sql).';
  }
  if (/duplicate key/i.test(raw)) {
    return 'Ya existe un registro con esos datos.';
  }
  if (/foreign key/i.test(raw)) {
    return 'No se puede porque otro registro lo está usando (por ejemplo, hay dulces con esta marca, categoría o tipo).';
  }
  if (/invalid login credentials/i.test(raw)) {
    return 'Correo o contraseña incorrectos.';
  }
  if (/wholesale_price/i.test(raw) && /schema cache|does not exist/i.test(raw)) {
    return 'Falta aplicar la migración de Supabase que agrega la columna wholesale_price. Ejecuta supabase/migrations/20261221_add_wholesale_price.sql en el SQL Editor.';
  }
  if (/banner_type|image_url/i.test(raw) && /schema cache|does not exist/i.test(raw)) {
    return 'Falta aplicar la migración de Supabase para los banners de imagen. Vuelve a ejecutar supabase/schema.sql en el SQL Editor.';
  }
  return raw;
}
