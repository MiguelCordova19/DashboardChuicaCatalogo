import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { Brand } from '../types';
import { BRAND_BUCKET, friendlyError, supabase, uploadImage } from '../lib/supabase';
import { useFileDrop } from '../lib/useFileDrop';
import { ConfirmDialog, EmptyState, ErrorBanner, Modal } from './ui';

interface BrandsPanelProps {
  brands: Brand[];
  onChanged: () => Promise<void>;
}

interface BrandFormState {
  id: string | null;
  name: string;
  initials: string;
  color: string;
  sortOrder: string;
  logoUrl: string | null;
}

function initialsFromName(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
  return letters || '?';
}

function safeHex(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#1B3A93';
}

export function BrandsPanel({ brands, onChanged }: BrandsPanelProps) {
  const [form, setForm] = useState<BrandFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);

  const [deleting, setDeleting] = useState<Brand | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const ordered = [...brands].sort(
    (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'es')
  );

  function updateForm(patch: Partial<BrandFormState>) {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function openCreate() {
    const nextOrder = brands.reduce((max, brand) => Math.max(max, brand.sort_order), -1) + 1;
    setForm({
      id: null,
      name: '',
      initials: '',
      color: '#1B3A93',
      sortOrder: String(nextOrder),
      logoUrl: null,
    });
    setFormError(null);
    setActionError(null);
  }

  function openEdit(brand: Brand) {
    setForm({
      id: brand.id,
      name: brand.name,
      initials: brand.initials,
      color: safeHex(brand.color),
      sortOrder: String(brand.sort_order),
      logoUrl: brand.logo_url,
    });
    setFormError(null);
    setActionError(null);
  }

  async function uploadLogo(files: File[]) {
    const file = files[0];
    if (!file || uploadBusy || saving) return;
    setUploadBusy(true);
    setFormError(null);
    try {
      const url = await uploadImage(BRAND_BUCKET, file, 2);
      updateForm({ logoUrl: url });
    } catch (uploadError) {
      setFormError(friendlyError(uploadError));
    } finally {
      setUploadBusy(false);
    }
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    void uploadLogo(files);
  }

  const { dragActive: dropActive, dropZoneProps } = useFileDrop({
    disabled: uploadBusy || saving || !form,
    multiple: false,
    onFiles: (files) => void uploadLogo(files),
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !form) return;

    const name = form.name.trim();
    if (!name) {
      setFormError('Escribe el nombre de la marca.');
      return;
    }

    const payload = {
      name,
      initials: form.initials.trim().toUpperCase() || initialsFromName(name),
      color: safeHex(form.color),
      sort_order: Number.isFinite(Number(form.sortOrder)) ? Math.trunc(Number(form.sortOrder)) : 0,
      logo_url: form.logoUrl,
    };

    setSaving(true);
    setFormError(null);
    const result = form.id
      ? await supabase.from('brands').update(payload).eq('id', form.id)
      : await supabase.from('brands').insert(payload);

    if (result.error) {
      setSaving(false);
      setFormError(friendlyError(result.error));
      return;
    }
    await onChanged();
    setSaving(false);
    setForm(null);
  }

  async function handleDelete() {
    if (!supabase || !deleting) return;
    setDeleteBusy(true);
    setActionError(null);
    const { error: deleteError } = await supabase.from('brands').delete().eq('id', deleting.id);
    setDeleteBusy(false);
    setDeleting(null);
    if (deleteError) {
      setActionError(friendlyError(deleteError));
      return;
    }
    await onChanged();
  }

  return (
    <section className="panel">
      <div className="panel-toolbar">
        <p className="muted toolbar-text">
          Marcas de dulces. El logo que subas se muestra en las tarjetas de la app; si no tiene logo se usan
          las iniciales con el color de marca.
        </p>
        <div className="toolbar-actions">
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            + Nueva marca
          </button>
        </div>
      </div>

      <ErrorBanner message={actionError} />

      {ordered.length === 0 ? (
        <EmptyState
          title="Aún no hay marcas"
          subtitle="Crea tu primera marca con el botón «Nueva marca»."
        />
      ) : (
        <div className="card-grid">
          {ordered.map((brand) => (
            <article className="entity-card" key={brand.id}>
              <div className="entity-card-head">
                {brand.logo_url ? (
                  <img className="brand-logo" src={brand.logo_url} alt={`Logo de ${brand.name}`} loading="lazy" />
                ) : (
                  <div className="brand-logo brand-logo-initials" style={{ color: safeHex(brand.color) }}>
                    {brand.initials}
                  </div>
                )}
                <div>
                  <h3>{brand.name}</h3>
                  <span className="muted small">Orden {brand.sort_order}</span>
                </div>
              </div>
              <div className="entity-meta">
                <span className="color-swatch" style={{ background: safeHex(brand.color) }} />
                <span>
                  {safeHex(brand.color)} · Iniciales: <strong>{brand.initials}</strong>
                </span>
              </div>
              <div className="row-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(brand)}>
                  Editar
                </button>
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  onClick={() => {
                    setActionError(null);
                    setDeleting(brand);
                  }}
                >
                  Eliminar
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {form && (
        <Modal
          title={form.id ? 'Editar marca' : 'Nueva marca'}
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
                form="brand-form"
                className="btn btn-primary"
                disabled={saving || uploadBusy}
              >
                {saving ? 'Guardando...' : form.id ? 'Guardar cambios' : 'Crear marca'}
              </button>
            </>
          }
        >
          <form id="brand-form" className="form-grid" onSubmit={handleSubmit}>
            <div className="span-2">
              <ErrorBanner message={formError} />
            </div>

            <label className="field span-2">
              <span>Nombre de la marca *</span>
              <input
                value={form.name}
                onChange={(event) => updateForm({ name: event.target.value })}
                maxLength={80}
                required
                placeholder="Ej. Mars Wrigley"
              />
            </label>

            <label className="field">
              <span>Iniciales</span>
              <input
                value={form.initials}
                onChange={(event) => updateForm({ initials: event.target.value.toUpperCase() })}
                maxLength={3}
                placeholder="Se calculan del nombre"
              />
            </label>

            <label className="field">
              <span>Color de marca</span>
              <div className="color-input-row">
                <input
                  type="color"
                  value={safeHex(form.color)}
                  onChange={(event) => updateForm({ color: event.target.value.toUpperCase() })}
                />
                <input
                  value={form.color}
                  onChange={(event) => updateForm({ color: event.target.value })}
                  maxLength={7}
                  placeholder="#1B3A93"
                />
              </div>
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
              <span>Logo de la marca</span>
              <div
                className={`upload-row drop-zone${dropActive ? ' drag-active' : ''}`}
                data-drop-label="Suelta el logo aquí para subirlo"
                {...dropZoneProps}
              >
                {form.logoUrl ? (
                  <img className="image-preview image-preview-logo" src={form.logoUrl} alt="Vista previa del logo" />
                ) : (
                  <div className="brand-logo brand-logo-initials brand-logo-preview">
                    {form.initials || initialsFromName(form.name)}
                  </div>
                )}
                <div className="upload-actions">
                  <label className={`btn btn-ghost file-btn${uploadBusy || saving ? ' disabled' : ''}`}>
                    {uploadBusy ? 'Subiendo...' : form.logoUrl ? 'Cambiar logo' : 'Subir logo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFile}
                      disabled={uploadBusy || saving}
                      hidden
                    />
                  </label>
                  {form.logoUrl && (
                    <button
                      type="button"
                      className="btn btn-danger-ghost"
                      onClick={() => updateForm({ logoUrl: null })}
                      disabled={uploadBusy || saving}
                    >
                      Quitar logo
                    </button>
                  )}
                  <span className="hint">
                    JPG, PNG o WebP con fondo transparente o blanco (máx. 2 MB). También puedes
                    arrastrar y soltar la imagen en esta zona. Recomendado: 256×256 px.
                  </span>
                </div>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="Eliminar marca"
          message={`¿Seguro que quieres eliminar «${deleting.name}»? Si hay dulces con esta marca, primero debes cambiarlos o eliminarlos.`}
          busy={deleteBusy}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
