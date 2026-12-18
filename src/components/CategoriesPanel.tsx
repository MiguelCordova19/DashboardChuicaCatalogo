import { useState, type FormEvent } from 'react';
import type { CandyType, Category } from '../types';
import { friendlyError, supabase } from '../lib/supabase';
import { ConfirmDialog, EmptyState, ErrorBanner, Modal } from './ui';

interface CategoriesPanelProps {
  categories: Category[];
  types: CandyType[];
  onChanged: () => Promise<void>;
}

interface CategoryFormState {
  id: string | null;
  name: string;
  softColor: string;
  accentColor: string;
  sortOrder: string;
}

interface TypeFormState {
  id: string | null;
  name: string;
  categoryId: string;
  sortOrder: string;
}

type Deleting = { kind: 'category' | 'type'; id: string; name: string };

function safeHex(color: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : fallback;
}

export function CategoriesPanel({ categories, types, onChanged }: CategoriesPanelProps) {
  const [categoryForm, setCategoryForm] = useState<CategoryFormState | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categorySaving, setCategorySaving] = useState(false);

  const [typeForm, setTypeForm] = useState<TypeFormState | null>(null);
  const [typeError, setTypeError] = useState<string | null>(null);
  const [typeSaving, setTypeSaving] = useState(false);

  const [deleting, setDeleting] = useState<Deleting | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const orderedCategories = [...categories].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'es')
  );
  const orderedTypes = [...types].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'es')
  );
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  // --- Categorías ---------------------------------------------------------

  function openCreateCategory() {
    const nextOrder =
      categories.reduce((max, category) => Math.max(max, category.sort_order), -1) + 1;
    setCategoryForm({
      id: null,
      name: '',
      softColor: '#FFE9DD',
      accentColor: '#F36B2E',
      sortOrder: String(nextOrder),
    });
    setCategoryError(null);
    setActionError(null);
  }

  function openEditCategory(category: Category) {
    setCategoryForm({
      id: category.id,
      name: category.name,
      softColor: safeHex(category.soft_color, '#FFE9DD'),
      accentColor: safeHex(category.accent_color, '#F36B2E'),
      sortOrder: String(category.sort_order),
    });
    setCategoryError(null);
    setActionError(null);
  }

  async function handleCategorySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !categoryForm) return;
    const name = categoryForm.name.trim();
    if (!name) {
      setCategoryError('Escribe el nombre de la categoría.');
      return;
    }
    const payload = {
      name,
      soft_color: safeHex(categoryForm.softColor, '#FFE9DD'),
      accent_color: safeHex(categoryForm.accentColor, '#F36B2E'),
      sort_order: Number.isFinite(Number(categoryForm.sortOrder))
        ? Math.trunc(Number(categoryForm.sortOrder))
        : 0,
    };
    setCategorySaving(true);
    setCategoryError(null);
    const result = categoryForm.id
      ? await supabase.from('categories').update(payload).eq('id', categoryForm.id)
      : await supabase.from('categories').insert(payload);
    if (result.error) {
      setCategorySaving(false);
      setCategoryError(friendlyError(result.error));
      return;
    }
    await onChanged();
    setCategorySaving(false);
    setCategoryForm(null);
  }

  // --- Tipos de dulce -----------------------------------------------------

  function openCreateType() {
    const firstCategory = orderedCategories[0];
    if (!firstCategory) return;
    const nextOrder = types.reduce((max, type) => Math.max(max, type.sort_order), -1) + 1;
    setTypeForm({
      id: null,
      name: '',
      categoryId: firstCategory.id,
      sortOrder: String(nextOrder),
    });
    setTypeError(null);
    setActionError(null);
  }

  function openEditType(type: CandyType) {
    setTypeForm({
      id: type.id,
      name: type.name,
      categoryId: type.category_id,
      sortOrder: String(type.sort_order),
    });
    setTypeError(null);
    setActionError(null);
  }

  async function handleTypeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !typeForm) return;
    const name = typeForm.name.trim();
    if (!name) {
      setTypeError('Escribe el nombre del tipo de dulce.');
      return;
    }
    if (!typeForm.categoryId) {
      setTypeError('Selecciona una categoría.');
      return;
    }
    const payload = {
      name,
      category_id: typeForm.categoryId,
      sort_order: Number.isFinite(Number(typeForm.sortOrder))
        ? Math.trunc(Number(typeForm.sortOrder))
        : 0,
    };
    setTypeSaving(true);
    setTypeError(null);
    const result = typeForm.id
      ? await supabase.from('candy_types').update(payload).eq('id', typeForm.id)
      : await supabase.from('candy_types').insert(payload);
    if (result.error) {
      setTypeSaving(false);
      setTypeError(friendlyError(result.error));
      return;
    }
    await onChanged();
    setTypeSaving(false);
    setTypeForm(null);
  }

  // --- Eliminar -----------------------------------------------------------

  async function handleDelete() {
    if (!supabase || !deleting) return;
    setDeleteBusy(true);
    setActionError(null);
    const table = deleting.kind === 'category' ? 'categories' : 'candy_types';
    const { error: deleteError } = await supabase.from(table).delete().eq('id', deleting.id);
    setDeleteBusy(false);
    setDeleting(null);
    if (deleteError) {
      setActionError(friendlyError(deleteError));
      return;
    }
    await onChanged();
  }

  const deleteMessage =
    deleting?.kind === 'category'
      ? `¿Eliminar la categoría «${deleting.name}»? También se eliminarán sus tipos de dulce. Si hay dulces con esta categoría, primero debes cambiarlos o eliminarlos.`
      : `¿Eliminar el tipo «${deleting?.name ?? ''}»? Si hay dulces con este tipo, primero debes cambiarlos o eliminarlos.`;

  return (
    <section className="panel">
      <ErrorBanner message={actionError} />

      <div className="two-col">
        <div className="subpanel">
          <div className="subpanel-head">
            <div>
              <h3>Categorías</h3>
              <p className="muted small">
                Agrupan los dulces y definen los colores de sus tarjetas en la app.
              </p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreateCategory}>
              + Nueva categoría
            </button>
          </div>

          {orderedCategories.length === 0 ? (
            <EmptyState title="Aún no hay categorías" subtitle="Crea la primera categoría." />
          ) : (
            <div className="list-rows">
              {orderedCategories.map((category) => (
                <div className="list-row" key={category.id}>
                  <div className="category-preview" style={{ background: category.soft_color }}>
                    <span className="cat-dot" style={{ background: category.accent_color }} />
                    <span>{category.name}</span>
                  </div>
                  <span className="muted small nowrap">Orden {category.sort_order}</span>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => openEditCategory(category)}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => {
                        setActionError(null);
                        setDeleting({ kind: 'category', id: category.id, name: category.name });
                      }}
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="subpanel">
          <div className="subpanel-head">
            <div>
              <h3>Tipos de dulce</h3>
              <p className="muted small">Cada tipo pertenece a una categoría y se usa en los filtros.</p>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={openCreateType}
              disabled={orderedCategories.length === 0}
            >
              + Nuevo tipo
            </button>
          </div>

          {orderedTypes.length === 0 ? (
            <EmptyState title="Aún no hay tipos de dulce" subtitle="Crea el primero después de tener categorías." />
          ) : (
            <div className="list-rows">
              {orderedTypes.map((type) => {
                const category = categoryById.get(type.category_id);
                return (
                  <div className="list-row" key={type.id}>
                    <div className="type-info">
                      <strong>{type.name}</strong>
                      <span className="muted small">
                        <span
                          className="cat-dot"
                          style={{ background: category?.accent_color ?? '#999' }}
                        />
                        {categoryNameById.get(type.category_id) ?? 'Sin categoría'} · Orden {type.sort_order}
                      </span>
                    </div>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => openEditType(type)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        onClick={() => {
                          setActionError(null);
                          setDeleting({ kind: 'type', id: type.id, name: type.name });
                        }}
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {categoryForm && (
        <Modal
          title={categoryForm.id ? 'Editar categoría' : 'Nueva categoría'}
          onClose={() => {
            if (!categorySaving) setCategoryForm(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setCategoryForm(null)}
                disabled={categorySaving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="category-form"
                className="btn btn-primary"
                disabled={categorySaving}
              >
                {categorySaving ? 'Guardando...' : categoryForm.id ? 'Guardar cambios' : 'Crear categoría'}
              </button>
            </>
          }
        >
          <form id="category-form" className="form-grid" onSubmit={handleCategorySubmit}>
            <div className="span-2">
              <ErrorBanner message={categoryError} />
            </div>

            <div className="span-2 category-preview category-preview-big" style={{ background: safeHex(categoryForm.softColor, '#FFE9DD') }}>
              <span className="cat-dot" style={{ background: safeHex(categoryForm.accentColor, '#F36B2E') }} />
              <span>{categoryForm.name.trim() || 'Nombre de la categoría'}</span>
            </div>

            <label className="field span-2">
              <span>Nombre *</span>
              <input
                value={categoryForm.name}
                onChange={(event) =>
                  setCategoryForm((prev) => (prev ? { ...prev, name: event.target.value } : prev))
                }
                maxLength={60}
                required
                placeholder="Ej. Chocolates"
              />
            </label>

            <label className="field">
              <span>Color de fondo</span>
              <div className="color-input-row">
                <input
                  type="color"
                  value={safeHex(categoryForm.softColor, '#FFE9DD')}
                  onChange={(event) =>
                    setCategoryForm((prev) =>
                      prev ? { ...prev, softColor: event.target.value.toUpperCase() } : prev
                    )
                  }
                />
                <input
                  value={categoryForm.softColor}
                  onChange={(event) =>
                    setCategoryForm((prev) => (prev ? { ...prev, softColor: event.target.value } : prev))
                  }
                  maxLength={7}
                />
              </div>
            </label>

            <label className="field">
              <span>Color de acento</span>
              <div className="color-input-row">
                <input
                  type="color"
                  value={safeHex(categoryForm.accentColor, '#F36B2E')}
                  onChange={(event) =>
                    setCategoryForm((prev) =>
                      prev ? { ...prev, accentColor: event.target.value.toUpperCase() } : prev
                    )
                  }
                />
                <input
                  value={categoryForm.accentColor}
                  onChange={(event) =>
                    setCategoryForm((prev) =>
                      prev ? { ...prev, accentColor: event.target.value } : prev
                    )
                  }
                  maxLength={7}
                />
              </div>
            </label>

            <label className="field">
              <span>Orden</span>
              <input
                type="number"
                step="1"
                value={categoryForm.sortOrder}
                onChange={(event) =>
                  setCategoryForm((prev) => (prev ? { ...prev, sortOrder: event.target.value } : prev))
                }
              />
            </label>
          </form>
        </Modal>
      )}

      {typeForm && (
        <Modal
          title={typeForm.id ? 'Editar tipo de dulce' : 'Nuevo tipo de dulce'}
          onClose={() => {
            if (!typeSaving) setTypeForm(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setTypeForm(null)}
                disabled={typeSaving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="type-form"
                className="btn btn-primary"
                disabled={typeSaving}
              >
                {typeSaving ? 'Guardando...' : typeForm.id ? 'Guardar cambios' : 'Crear tipo'}
              </button>
            </>
          }
        >
          <form id="type-form" className="form-grid" onSubmit={handleTypeSubmit}>
            <div className="span-2">
              <ErrorBanner message={typeError} />
            </div>

            <label className="field span-2">
              <span>Nombre *</span>
              <input
                value={typeForm.name}
                onChange={(event) =>
                  setTypeForm((prev) => (prev ? { ...prev, name: event.target.value } : prev))
                }
                maxLength={60}
                required
                placeholder="Ej. Chocolate de leche"
              />
            </label>

            <label className="field">
              <span>Categoría *</span>
              <select
                value={typeForm.categoryId}
                onChange={(event) =>
                  setTypeForm((prev) => (prev ? { ...prev, categoryId: event.target.value } : prev))
                }
                required
              >
                {orderedCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Orden</span>
              <input
                type="number"
                step="1"
                value={typeForm.sortOrder}
                onChange={(event) =>
                  setTypeForm((prev) => (prev ? { ...prev, sortOrder: event.target.value } : prev))
                }
              />
            </label>
          </form>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title={deleting.kind === 'category' ? 'Eliminar categoría' : 'Eliminar tipo de dulce'}
          message={deleteMessage}
          busy={deleteBusy}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
