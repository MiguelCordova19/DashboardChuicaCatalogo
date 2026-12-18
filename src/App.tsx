import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { friendlyError, isSupabaseConfigured, supabase } from './lib/supabase';
import type { Banner, Brand, CandyType, Category } from './types';
import { ConfigGuide } from './components/ConfigGuide';
import { Login } from './components/Login';
import { ProductsPanel } from './components/ProductsPanel';
import { BrandsPanel } from './components/BrandsPanel';
import { CategoriesPanel } from './components/CategoriesPanel';
import { BannersPanel } from './components/BannersPanel';
import { ErrorBanner, Spinner } from './components/ui';

type Tab = 'products' | 'brands' | 'categories' | 'banners';

const TAB_INFO: Record<Tab, { label: string; title: string; subtitle: string }> = {
  products: {
    label: 'Dulces',
    title: 'Dulces',
    subtitle:
      'Crea, edita y elimina los dulces del catálogo. Los cambios se guardan en Supabase y la app los muestra al instante.',
  },
  brands: {
    label: 'Marcas',
    title: 'Marcas',
    subtitle: 'Empresas de dulces: nombre, iniciales, color y logo que se muestra en la app.',
  },
  categories: {
    label: 'Categorías y tipos',
    title: 'Categorías y tipos',
    subtitle: 'Organiza el catálogo: categorías con sus colores y los tipos de dulce de cada una.',
  },
  banners: {
    label: 'Banners',
    title: 'Banners',
    subtitle: 'Anuncios del carrusel de la pantalla de inicio de la app: etiqueta, título, subtítulo y colores.',
  },
};

const TABS: Tab[] = ['products', 'brands', 'categories', 'banners'];

export default function App() {
  if (!isSupabaseConfigured) return <ConfigGuide />;
  return <DashboardApp />;
}

function DashboardApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  if (session === undefined) {
    return (
      <div className="full-center">
        <Spinner label="Cargando sesión..." />
      </div>
    );
  }
  if (!session) return <Login />;
  return <Admin session={session} />;
}

function Admin({ session }: { session: Session }) {
  const [tab, setTab] = useState<Tab>('products');
  const [categories, setCategories] = useState<Category[]>([]);
  const [types, setTypes] = useState<CandyType[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [bannersError, setBannersError] = useState<string | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const loadMeta = useCallback(async () => {
    if (!supabase) return;
    setMetaError(null);
    const [categoryRes, typeRes, brandRes, bannersRes] = await Promise.all([
      supabase
        .from('categories')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('candy_types')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('brands')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('banners')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('title', { ascending: true }),
    ]);

    const firstError = categoryRes.error ?? typeRes.error ?? brandRes.error;
    if (firstError) {
      setMetaError(friendlyError(firstError));
      return;
    }
    setCategories((categoryRes.data ?? []) as Category[]);
    setTypes((typeRes.data ?? []) as CandyType[]);
    setBrands((brandRes.data ?? []) as Brand[]);

    // Los banners son tolerantes: si falta migrar la tabla, el resto del
    // dashboard sigue funcionando y se muestra un aviso en esa pestaña.
    if (bannersRes.error) {
      setBanners([]);
      setBannersError(
        'No se pudo leer la tabla de banners. Ejecuta de nuevo supabase/schema.sql en Supabase para crearla.'
      );
    } else {
      setBanners((bannersRes.data ?? []) as Banner[]);
      setBannersError(null);
    }
  }, []);

  useEffect(() => {
    setMetaLoading(true);
    void loadMeta().finally(() => setMetaLoading(false));
  }, [loadMeta, retryKey]);

  // Recarga silenciosa (sin tapar las pantallas) tras guardar o eliminar.
  const reloadMeta = useCallback(async () => {
    await loadMeta();
  }, [loadMeta]);

  const info = TAB_INFO[tab];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-head">
          <div className="logo-circle logo-small">C</div>
          <div>
            <strong>CHUICA</strong>
            <span>Dashboard</span>
          </div>
        </div>

        <nav className="nav" aria-label="Secciones del dashboard">
          {TABS.map((key) => (
            <button
              key={key}
              type="button"
              className={tab === key ? 'nav-item active' : 'nav-item'}
              onClick={() => setTab(key)}
            >
              {TAB_INFO[key].label}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span className="user-email" title={session.user.email ?? ''}>
            {session.user.email}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void supabase?.auth.signOut()}
          >
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <h1>{info.title}</h1>
          <p>{info.subtitle}</p>
        </header>

        {metaLoading ? (
          <div className="panel">
            <Spinner label="Cargando datos desde Supabase..." />
          </div>
        ) : metaError ? (
          <div className="panel">
            <ErrorBanner message={metaError} />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setRetryKey((key) => key + 1)}
            >
              Reintentar
            </button>
          </div>
        ) : tab === 'products' ? (
          <ProductsPanel categories={categories} types={types} brands={brands} />
        ) : tab === 'brands' ? (
          <BrandsPanel brands={brands} onChanged={reloadMeta} />
        ) : tab === 'categories' ? (
          <CategoriesPanel categories={categories} types={types} onChanged={reloadMeta} />
        ) : (
          <BannersPanel banners={banners} bannersError={bannersError} onChanged={reloadMeta} />
        )}
      </main>
    </div>
  );
}
