import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BADGE_LABELS,
  type Brand,
  type CandyType,
  type Category,
  type Product,
  type ProductBadge,
} from '../types';
import { friendlyError, PRODUCT_BUCKET, supabase, uploadImage } from '../lib/supabase';
import { useFileDrop } from '../lib/useFileDrop';
import { ConfirmDialog, EmptyState, ErrorBanner, Modal, Spinner } from './ui';

const PAGE_SIZE = 10;

interface ProductsPanelProps {
  categories: Category[];
  types: CandyType[];
  brands: Brand[];
}

interface ProductFormState {
  id: string | null;
  name: string;
  description: string;
  price: string;
  wholesalePrice: string;
  categoryId: string;
  typeId: string;
  brandId: string;
  badge: '' | ProductBadge;
  inStock: boolean;
  sortOrder: string;
  imageUrls: string[];
}

export function ProductsPanel({ categories, types, brands }: ProductsPanelProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<ProductFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);

  const [deleting, setDeleting] = useState<Product | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [stockBusyId, setStockBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const brandNameById = useMemo(() => new Map(brands.map((b) => [b.id, b.name])), [brands]);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const typeNameById = useMemo(() => new Map(types.map((t) => [t.id, t.name])), [types]);
  const orderedTypes = useMemo(() => {
    const categoryOrder = new Map(categories.map((c, index) => [c.id, index]));
    return [...types].sort((a, b) => {
      const orderA = categoryOrder.get(a.category_id) ?? Number.MAX_SAFE_INTEGER;
      const orderB = categoryOrder.get(b.category_id) ?? Number.MAX_SAFE_INTEGER;
      return orderA - orderB || a.name.localeCompare(b.name, 'es');
    });
  }, [categories, types]);
  const orderedBrands = useMemo(
    () => [...brands].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [brands]
  );
  const hasFilters = Boolean(query || typeFilter || brandFilter);

  // Búsqueda con un pequeño retardo para no consultar en cada tecla.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(queryInput.trim());
      setPage(0);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const loadProducts = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError(null);

    let request = supabase
      .from('products')
      .select('*', { count: 'exact' })
      .order('name', { ascending: true })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

    const safeQuery = query.replace(/[,()*"%\\]/g, ' ').replace(/\s+/g, ' ').trim();
    if (safeQuery) {
      request = request.or(`name.ilike.%${safeQuery}%,description.ilike.%${safeQuery}%`);
    }
    if (typeFilter) {
      request = request.eq('type_id', typeFilter);
    }
    if (brandFilter) {
      request = request.eq('brand_id', brandFilter);
    }

    const { data, error: loadError, count } = await request;
    if (loadError) {
      setError(friendlyError(loadError));
      setProducts([]);
      setTotal(0);
    } else {
      setProducts((data ?? []) as Product[]);
      setTotal(count ?? 0);
    }
    setLoading(false);
  }, [page, query, typeFilter, brandFilter]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts, reloadKey]);

  const canCreate = categories.length > 0 && types.length > 0 && brands.length > 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const formTypes = form ? types.filter((t) => t.category_id === form.categoryId) : [];

  function updateForm(patch: Partial<ProductFormState>) {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function clearFilters() {
    setQueryInput('');
    setQuery('');
    setTypeFilter('');
    setBrandFilter('');
    setPage(0);
  }

  function openCreate() {
    const firstCategory = categories[0];
    const firstType = types.find((t) => t.category_id === firstCategory?.id) ?? types[0];
    setForm({
      id: null,
      name: '',
      description: '',
      price: '',
      wholesalePrice: '',
      categoryId: firstCategory?.id ?? '',
      typeId: firstType?.id ?? '',
      brandId: brands[0]?.id ?? '',
      badge: '',
      inStock: true,
      sortOrder: String(total),
      imageUrls: [],
    });
    setFormError(null);
    setActionError(null);
  }

  function openEdit(product: Product) {
    setForm({
      id: product.id,
      name: product.name,
      description: product.description ?? '',
      price: String(product.price),
      wholesalePrice:
        product.wholesale_price === null || product.wholesale_price === undefined
          ? ''
          : String(product.wholesale_price),
      categoryId: product.category_id,
      typeId: product.type_id,
      brandId: product.brand_id,
      badge: product.badge ?? '',
      inStock: product.in_stock,
      sortOrder: String(product.sort_order),
      imageUrls: Array.isArray(product.image_urls) ? product.image_urls.filter(Boolean) : [],
    });
    setFormError(null);
    setActionError(null);
  }

  function handleCategoryChange(categoryId: string) {
    const firstType = types.find((t) => t.category_id === categoryId);
    updateForm({ categoryId, typeId: firstType?.id ?? '' });
  }

  async function uploadFiles(files: File[]) {
    if (files.length === 0 || uploadBusy || saving) return;
    setUploadBusy(true);
    setFormError(null);
    const uploaded: string[] = [];
    try {
      for (const file of files) {
        uploaded.push(await uploadImage(PRODUCT_BUCKET, file, 5));
      }
    } catch (uploadError) {
      setFormError(friendlyError(uploadError));
    } finally {
      if (uploaded.length > 0) {
        setForm((prev) =>
          prev ? { ...prev, imageUrls: [...prev.imageUrls, ...uploaded] } : prev
        );
      }
      setUploadBusy(false);
    }
  }

  function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    void uploadFiles(files);
  }

  const { dragActive: dropActive, dropZoneProps } = useFileDrop({
    disabled: uploadBusy || saving || !form,
    multiple: true,
    onFiles: (files) => void uploadFiles(files),
  });

  function removeImage(index: number) {
    updateForm({ imageUrls: form ? form.imageUrls.filter((_, i) => i !== index) : [] });
  }

  function makeCover(index: number) {
    if (!form || index <= 0) return;
    const chosen = form.imageUrls[index];
    updateForm({
      imageUrls: [chosen, ...form.imageUrls.filter((_, i) => i !== index)],
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !form) return;

    const name = form.name.trim();
    const price = Number(form.price);
    const wholesaleRaw = form.wholesalePrice.trim();
    const wholesalePrice = wholesaleRaw === '' ? null : Number(wholesaleRaw);
    if (!name) {
      setFormError('Escribe el nombre del dulce.');
      return;
    }
    if (!form.categoryId || !form.typeId || !form.brandId) {
      setFormError('Selecciona categoría, tipo de dulce y marca.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setFormError('El precio horizontal debe ser un número mayor o igual a 0.');
      return;
    }
    if (wholesalePrice !== null && (!Number.isFinite(wholesalePrice) || wholesalePrice < 0)) {
      setFormError('El precio mayorista debe ser un número mayor o igual a 0.');
      return;
    }

    const payload = {
      name,
      description: form.description.trim(),
      price,
      wholesale_price: wholesalePrice,
      category_id: form.categoryId,
      type_id: form.typeId,
      brand_id: form.brandId,
      badge: form.badge || null,
      in_stock: form.inStock,
      sort_order: Number.isFinite(Number(form.sortOrder)) ? Math.trunc(Number(form.sortOrder)) : 0,
      image_urls: form.imageUrls,
    };

    setSaving(true);
    setFormError(null);
    const result = form.id
      ? await supabase.from('products').update(payload).eq('id', form.id)
      : await supabase.from('products').insert(payload);
    setSaving(false);

    if (result.error) {
      setFormError(friendlyError(result.error));
      return;
    }
    setForm(null);
    setReloadKey((key) => key + 1);
  }

  async function toggleStock(product: Product) {
    if (!supabase || stockBusyId) return;
    const nextInStock = !product.in_stock;
    setStockBusyId(product.id);
    setActionError(null);
    const { error: updateError } = await supabase
      .from('products')
      .update({ in_stock: nextInStock })
      .eq('id', product.id);
    setStockBusyId(null);
    if (updateError) {
      setActionError(friendlyError(updateError));
      return;
    }
    setProducts((prev) =>
      prev.map((item) => (item.id === product.id ? { ...item, in_stock: nextInStock } : item))
    );
  }

  async function handleDelete() {
    if (!supabase || !deleting) return;
    setDeleteBusy(true);
    setActionError(null);
    const { error: deleteError } = await supabase.from('products').delete().eq('id', deleting.id);
    setDeleteBusy(false);
    setDeleting(null);
    if (deleteError) {
      setActionError(friendlyError(deleteError));
      return;
    }
    if (products.length === 1 && page > 0) {
      setPage(page - 1);
    } else {
      setReloadKey((key) => key + 1);
    }
  }

  return (
    <section className="panel">
      <div className="panel-toolbar">
        <div className="search-box">
          <input
            type="search"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            placeholder="Buscar dulce por nombre o descripción..."
            aria-label="Buscar dulce"
          />
        </div>
        <div className="toolbar-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={loading}
          >
            Recargar
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate} disabled={!canCreate}>
            + Nuevo dulce
          </button>
        </div>
      </div>

      <div className="filter-bar">
        <label className="filter-field">
          <span>Tipo de dulce</span>
          <select
            value={typeFilter}
            onChange={(event) => {
              setTypeFilter(event.target.value);
              setPage(0);
            }}
            aria-label="Filtrar por tipo de dulce"
          >
            <option value="">Todos los tipos</option>
            {orderedTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-field">
          <span>Marca</span>
          <select
            value={brandFilter}
            onChange={(event) => {
              setBrandFilter(event.target.value);
              setPage(0);
            }}
            aria-label="Filtrar por marca"
          >
            <option value="">Todas las marcas</option>
            {orderedBrands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        </label>
        {hasFilters && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
            Limpiar filtros
          </button>
        )}
      </div>

      {!canCreate && (
        <div className="alert alert-info">
          Antes de crear dulces necesitas al menos una categoría, un tipo de dulce y una marca. Créalos en
          las secciones del menú lateral.
        </div>
      )}

      <ErrorBanner message={actionError ?? error} />

      {loading ? (
        <Spinner label="Cargando dulces..." />
      ) : products.length === 0 ? (
        <EmptyState
          title={hasFilters ? 'No hay dulces que coincidan con los filtros' : 'Aún no hay dulces'}
          subtitle={
            hasFilters
              ? 'Prueba con otro término o limpia los filtros.'
              : 'Crea tu primer dulce con el botón «Nuevo dulce».'
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Dulce</th>
                <th>Marca</th>
                <th>Categoría / Tipo</th>
                <th>Precio horizontal</th>
                <th>Precio mayorista</th>
                <th>Estado</th>
                <th>Orden</th>
                <th className="col-actions">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => {
                const category = categoryById.get(product.category_id);
                const coverUrl = product.image_urls?.[0];
                const photoCount = product.image_urls?.length ?? 0;
                return (
                  <tr key={product.id}>
                    <td>
                      <div className="product-cell">
                        {coverUrl ? (
                          <div className="thumb-wrap">
                            <img className="thumb" src={coverUrl} alt={product.name} loading="lazy" />
                            {photoCount > 1 && <span className="photo-count">{photoCount}</span>}
                          </div>
                        ) : (
                          <div className="thumb thumb-empty">{product.name.charAt(0).toUpperCase()}</div>
                        )}
                        <div className="product-name">
                          <strong>{product.name}</strong>
                          {product.badge && (
                            <span className={`pill badge-${product.badge.toLowerCase()}`}>
                              {BADGE_LABELS[product.badge]}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>{brandNameById.get(product.brand_id) ?? '—'}</td>
                    <td>
                      <span className="cat-dot" style={{ background: category?.accent_color ?? '#999' }} />
                      {category?.name ?? '—'}
                      <div className="muted small">{typeNameById.get(product.type_id) ?? '—'}</div>
                    </td>
                    <td className="nowrap">S/ {Number(product.price).toFixed(2)}</td>
                    <td className="nowrap">
                      {product.wholesale_price === null || product.wholesale_price === undefined
                        ? '—'
                        : `S/ ${Number(product.wholesale_price).toFixed(2)}`}
                    </td>
                    <td>
                      <div className="stock-cell">
                        {product.in_stock ? (
                          <span className="pill pill-ok">Disponible</span>
                        ) : (
                          <span className="pill pill-off">Agotado</span>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => void toggleStock(product)}
                          disabled={stockBusyId !== null}
                          aria-label={
                            product.in_stock
                              ? `Desactivar stock de ${product.name}`
                              : `Activar stock de ${product.name}`
                          }
                        >
                          {stockBusyId === product.id
                            ? 'Actualizando...'
                            : product.in_stock
                              ? 'Desactivar stock'
                              : 'Activar stock'}
                        </button>
                      </div>
                    </td>
                    <td>{product.sort_order}</td>
                    <td className="col-actions">
                      <div className="row-actions">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(product)}>
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => {
                            setActionError(null);
                            setDeleting(product);
                          }}
                        >
                          Eliminar
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <div className="pagination">
          <span className="muted">
            Mostrando {page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} de {total} dulces
          </span>
          <div className="pager-buttons">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={page === 0 || loading}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
            >
              Anterior
            </button>
            <span>
              Página {page + 1} de {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={page + 1 >= totalPages || loading}
              onClick={() => setPage((current) => current + 1)}
            >
              Siguiente
            </button>
          </div>
        </div>
      )}

      {form && (
        <Modal
          wide
          title={form.id ? 'Editar dulce' : 'Nuevo dulce'}
          onClose={() => {
            if (!saving && !uploadBusy) setForm(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setForm(null)}
                disabled={saving || uploadBusy}
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="product-form"
                className="btn btn-primary"
                disabled={saving || uploadBusy}
              >
                {saving ? 'Guardando...' : form.id ? 'Guardar cambios' : 'Crear dulce'}
              </button>
            </>
          }
        >
          <form id="product-form" className="form-grid" onSubmit={handleSubmit}>
            <div className="span-2">
              <ErrorBanner message={formError} />
            </div>

            <label className="field span-2">
              <span>Nombre del dulce *</span>
              <input
                value={form.name}
                onChange={(event) => updateForm({ name: event.target.value })}
                maxLength={120}
                required
                placeholder="Ej. Carlos V"
              />
            </label>

            <label className="field span-2">
              <span>Descripción</span>
              <textarea
                rows={3}
                value={form.description}
                onChange={(event) => updateForm({ description: event.target.value })}
                maxLength={400}
                placeholder="Chocolate de leche con avellanas..."
              />
            </label>

            <label className="field">
              <span>Precio horizontal (S/) *</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.price}
                onChange={(event) => updateForm({ price: event.target.value })}
                required
                placeholder="4.50"
              />
            </label>

            <label className="field">
              <span>Precio mayorista (S/)</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.wholesalePrice}
                onChange={(event) => updateForm({ wholesalePrice: event.target.value })}
                placeholder="3.50"
              />
              <small className="hint field-hint">
                Opcional. En la app solo se muestra cuando el usuario pulsa «Ver precio mayorista».
              </small>
            </label>

            <label className="field">
              <span>Categoría *</span>
              <select
                value={form.categoryId}
                onChange={(event) => handleCategoryChange(event.target.value)}
                required
              >
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Tipo de dulce *</span>
              <select
                value={form.typeId}
                onChange={(event) => updateForm({ typeId: event.target.value })}
                required
              >
                {formTypes.length === 0 && <option value="">Sin tipos para esta categoría</option>}
                {formTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Marca *</span>
              <select
                value={form.brandId}
                onChange={(event) => updateForm({ brandId: event.target.value })}
                required
              >
                {brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Etiqueta</span>
              <select
                value={form.badge}
                onChange={(event) => updateForm({ badge: event.target.value as '' | ProductBadge })}
              >
                <option value="">Sin etiqueta</option>
                {(Object.keys(BADGE_LABELS) as ProductBadge[]).map((badge) => (
                  <option key={badge} value={badge}>
                    {BADGE_LABELS[badge]}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Orden</span>
              <input
                type="number"
                step="1"
                value={form.sortOrder}
                onChange={(event) => updateForm({ sortOrder: event.target.value })}
              />
            </label>

            <div className="field span-2">
              <span>Fotos del dulce</span>
              <div
                className={`drop-zone${dropActive ? ' drag-active' : ''}`}
                data-drop-label="Suelta las fotos aquí para subirlas"
                {...dropZoneProps}
              >
                {form.imageUrls.length > 0 ? (
                  <div className="image-list">
                    {form.imageUrls.map((url, index) => (
                      <div className="image-item" key={`${url}-${index}`}>
                        <div className="image-item-frame">
                          <img
                            className="image-preview"
                            src={url}
                            alt={`Foto ${index + 1} de ${form.name || 'dulce'}`}
                          />
                          {index === 0 && <span className="cover-tag">Portada</span>}
                        </div>
                        <div className="image-item-actions">
                          {index > 0 && (
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => makeCover(index)}
                              disabled={uploadBusy || saving}
                            >
                              Usar de portada
                            </button>
                          )}
                          <button
                            type="button"
                            className="link-btn link-danger"
                            onClick={() => removeImage(index)}
                            disabled={uploadBusy || saving}
                          >
                            Quitar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="image-preview image-preview-empty">Sin fotos</div>
                )}
                <div className="upload-actions">
                  <label className={`btn btn-ghost file-btn${uploadBusy || saving ? ' disabled' : ''}`}>
                    {uploadBusy ? 'Subiendo...' : form.imageUrls.length > 0 ? 'Agregar más fotos' : 'Subir fotos'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handleFiles}
                      disabled={uploadBusy || saving}
                      hidden
                    />
                  </label>
                  <span className="hint">
                    JPG, PNG o WebP (máx. 5 MB cada una). Puedes subir varias fotos o arrastrarlas y
                    soltarlas en esta zona; la primera es la portada que se ve en las tarjetas y en el
                    detalle se deslizan todas. Recomendado: 800×800 px y menos de 300 KB por foto.
                  </span>
                </div>
              </div>
            </div>

            <label className="checkbox span-2">
              <input
                type="checkbox"
                checked={form.inStock}
                onChange={(event) => updateForm({ inStock: event.target.checked })}
              />
              <span>Disponible (en stock)</span>
            </label>
          </form>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="Eliminar dulce"
          message={`¿Seguro que quieres eliminar «${deleting.name}»? Esta acción no se puede deshacer y el dulce dejará de aparecer en la app.`}
          busy={deleteBusy}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
