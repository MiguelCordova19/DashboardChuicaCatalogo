export type ProductBadge = 'NEW' | 'POPULAR' | 'SEASONAL';

export const BADGE_LABELS: Record<ProductBadge, string> = {
  NEW: 'Nuevo',
  POPULAR: 'Popular',
  SEASONAL: 'Temporada',
};

export interface Category {
  id: string;
  name: string;
  soft_color: string;
  accent_color: string;
  sort_order: number;
}

export interface CandyType {
  id: string;
  name: string;
  category_id: string;
  sort_order: number;
}

export interface Brand {
  id: string;
  name: string;
  initials: string;
  color: string;
  logo_url: string | null;
  sort_order: number;
}

export type BannerType = 'text' | 'image';

export interface Banner {
  id: string;
  banner_type: BannerType;
  tag: string;
  title: string;
  subtitle: string;
  start_color: string;
  end_color: string;
  image_url: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  /** Precio horizontal (venta al público). Se guarda en la columna `price`. */
  price: number;
  /** Precio mayorista opcional. La app solo lo muestra si el usuario lo pide. */
  wholesale_price: number | null;
  category_id: string;
  type_id: string;
  brand_id: string;
  image_urls: string[];
  in_stock: boolean;
  badge: ProductBadge | null;
  sort_order: number;
}
