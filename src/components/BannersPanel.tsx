import { useState, type FormEvent } from 'react';
import type { Banner } from '../types';
import { friendlyError, supabase } from '../lib/supabase';
import { ConfirmDialog, EmptyState, ErrorBanner, Modal } from './ui';

interface BannersPanelProps {
  banners: Banner[];
  bannersError: string | null;
  onChanged: () => Promise<void>;
}

interface BannerFormState {
  id: string | null;
  tag: string;
  title: string;
  subtitle: string;
  startColor: string;
  endColor: string;
  sortOrder: string;
  isActive: boolean;
}

function safeHex(color: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : fallback;
}

export function BannersPanel({ banners, bannersError, onChanged }: BannersPanelProps) {
  const [form, setForm] = useState<BannerFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<Banner | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const ordered = [...banners].sort(
    (a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title, 'es')
  );

  function updateForm(patch: Partial<BannerFormState>) {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function openCreate() {
    const nextOrder = banners.reduce((max, banner) => Math.max(max, banner.sort_order), -1) + 1;
    setForm({
      id: null,
      tag: 'NUEVO',
      title: '',
      subtitle: '',
      startColor: '#F36B2E',
      endColor: '#F59A1E',
      sortOrder: String(nextOrder),
      isActive: true,
    });
    setFormError(null);
    setActionError(null);
  }

  function openEdit(banner: Banner) {
    setForm({
      id: banner.id,
      tag: banner.tag,
      title: banner.title,
      subtitle: banner.subtitle ?? '',
      startColor: safeHex(banner.start_color, '#F36B2E'),
      endColor: safeHex(banner.end_color, '#F59A1E'),
      sortOrder: String(banner.sort_order),
      isActive: banner.is_active,
    });
    setFormError(null);
    setActionError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !form) return;

    const tag = form.tag.trim();
    const title = form.title.trim();
    if (!tag) {
      setFormError('Escribe la etiqueta (por ejemplo NUEVO, CLÁSICOS, POPULARES).');
      return;
    }
    if (!title) {
      setFormError('Escribe el título del banner.');
      return;
    }

    const payload = {
      tag,
      title,
      subtitle: form.subtitle.trim(),
      start_color: safeHex(form.startColor, '#F36B2E'),
      end_color: safeHex(form.endColor, '#F59A1E'),
      sort_order: Number.isFinite(Number(form.sortOrder)) ? Math.trunc(Number(form.sortOrder)) : 0,
      is_active: form.isActive,
    };

    setSaving(true);
    setFormError(null);
    const result = form.id
      ? await supabase.from('banners').update(payload).eq('id', form.id)
      : await supabase.from('banners').insert(payload);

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
    const { error: deleteError } = await supabase.from('banners').delete().eq('id', deleting.id);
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
          Banners del carrusel de Inicio en la app. Solo se muestran los que estén activos; el orden
          menor aparece primero. Si no hay ninguno activo, la app usa los banners locales.
        </p>
        <div className="toolbar-actions">
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            + Nuevo banner
          </button>
        </div>
      </div>

      <ErrorBanner message={actionError ?? bannersError} />

      {ordered.length === 0 && !bannersError ? (
        <EmptyState
          title="Aún no hay banners"
          subtitle="Crea el primero con el botón «Nuevo banner» (o ejecuta supabase/seed.sql para tener 3 de ejemplo)."
        />
      ) : (
        <div className="banner-grid">
          {ordered.map((banner) => (
            <article className="banner-card" key={banner.id}>
              <div
                className="banner-preview"
                style={{
                  background: `linear-gradient(120deg, ${safeHex(banner.start_color, '#F36B2E')}, ${safeHex(banner.end_color, '#F59A1E')})`,
                }}
              >
                <span className="banner-tag">{banner.tag}</span>
                <strong>{banner.title}</strong>
                <span className="banner-subtitle">{banner.subtitle}</span>
              </div>
              <div className="banner-meta">
                {banner.is_active ? (
                  <span className="pill pill-ok">Activo</span>
                ) : (
                  <span className="pill pill-off">Inactivo</span>
                )}
                <span className="muted small">Orden {banner.sort_order}</span>
                <div className="row-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(banner)}>
                    Editar
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => {
                      setActionError(null);
                      setDeleting(banner);
                    }}
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {form && (
        <Modal
          title={form.id ? 'Editar banner' : 'Nuevo banner'}
          onClose={() => {
            if (!saving) setForm(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setForm(null)}
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="banner-form"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? 'Guardando...' : form.id ? 'Guardar cambios' : 'Crear banner'}
              </button>
            </>
          }
        >
          <form id="banner-form" className="form-grid" onSubmit={handleSubmit}>
            <div className="span-2">
              <ErrorBanner message={formError} />
            </div>

            <div
              className="banner-preview span-2"
              style={{
                background: `linear-gradient(120deg, ${safeHex(form.startColor, '#F36B2E')}, ${safeHex(form.endColor, '#F59A1E')})`,
              }}
            >
              <span className="banner-tag">{form.tag.trim() || 'ETIQUETA'}</span>
              <strong>{form.title.trim() || 'Título del banner'}</strong>
              <span className="banner-subtitle">{form.subtitle.trim() || 'Subtítulo opcional'}</span>
            </div>

            <label className="field">
              <span>Etiqueta *</span>
              <input
                value={form.tag}
                onChange={(event) => updateForm({ tag: event.target.value.toUpperCase() })}
                maxLength={20}
                required
                placeholder="NUEVO"
              />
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

            <label className="field span-2">
              <span>Título *</span>
              <input
                value={form.title}
                onChange={(event) => updateForm({ title: event.target.value })}
                maxLength={40}
                required
                placeholder="Nuevos sabores"
              />
            </label>

            <label className="field span-2">
              <span>Subtítulo</span>
              <input
                value={form.subtitle}
                onChange={(event) => updateForm({ subtitle: event.target.value })}
                maxLength={80}
                placeholder="Descubre la colección de temporada"
              />
            </label>

            <label className="field">
              <span>Color inicial</span>
              <div className="color-input-row">
                <input
                  type="color"
                  value={safeHex(form.startColor, '#F36B2E')}
                  onChange={(event) => updateForm({ startColor: event.target.value.toUpperCase() })}
                />
                <input
                  value={form.startColor}
                  onChange={(event) => updateForm({ startColor: event.target.value })}
                  maxLength={7}
                />
              </div>
            </label>

            <label className="field">
              <span>Color final</span>
              <div className="color-input-row">
                <input
                  type="color"
                  value={safeHex(form.endColor, '#F59A1E')}
                  onChange={(event) => updateForm({ endColor: event.target.value.toUpperCase() })}
                />
                <input
                  value={form.endColor}
                  onChange={(event) => updateForm({ endColor: event.target.value })}
                  maxLength={7}
                />
              </div>
            </label>

            <label className="checkbox span-2">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => updateForm({ isActive: event.target.checked })}
              />
              <span>Activo (visible en la app)</span>
            </label>
          </form>
        </Modal>
      )}

      {deleting && (
        <ConfirmDialog
          title="Eliminar banner"
          message={`¿Seguro que quieres eliminar el banner «${deleting.title}»? Dejará de mostrarse en la app.`}
          busy={deleteBusy}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
