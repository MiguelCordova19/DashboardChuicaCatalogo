import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { Banner, BannerType } from '../types';
import { BANNER_BUCKET, friendlyError, supabase, uploadImage } from '../lib/supabase';
import { useFileDrop } from '../lib/useFileDrop';
import { ConfirmDialog, EmptyState, ErrorBanner, Modal } from './ui';

interface BannersPanelProps {
  banners: Banner[];
  bannersError: string | null;
  onChanged: () => Promise<void>;
}

interface BannerFormState {
  id: string | null;
  bannerType: BannerType;
  tag: string;
  title: string;
  subtitle: string;
  startColor: string;
  endColor: string;
  imageUrl: string | null;
  sortOrder: string;
  isActive: boolean;
}

function safeHex(color: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : fallback;
}

function bannerTypeOf(banner: Banner): BannerType {
  return banner.banner_type === 'image' ? 'image' : 'text';
}

export function BannersPanel({ banners, bannersError, onChanged }: BannersPanelProps) {
  const [form, setForm] = useState<BannerFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);

  const [deleting, setDeleting] = useState<Banner | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const ordered = [...banners].sort(
    (a, b) => a.sort_order - b.sort_order || (a.title || '').localeCompare(b.title || '', 'es')
  );

  function updateForm(patch: Partial<BannerFormState>) {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function openCreate() {
    const nextOrder = banners.reduce((max, banner) => Math.max(max, banner.sort_order), -1) + 1;
    setForm({
      id: null,
      bannerType: 'text',
      tag: 'NUEVO',
      title: '',
      subtitle: '',
      startColor: '#F36B2E',
      endColor: '#F59A1E',
      imageUrl: null,
      sortOrder: String(nextOrder),
      isActive: true,
    });
    setFormError(null);
    setActionError(null);
  }

  function openEdit(banner: Banner) {
    const type = bannerTypeOf(banner);
    setForm({
      id: banner.id,
      bannerType: type,
      tag: banner.tag,
      title: type === 'image' && banner.title === 'Banner de imagen' ? '' : banner.title,
      subtitle: banner.subtitle ?? '',
      startColor: safeHex(banner.start_color, '#F36B2E'),
      endColor: safeHex(banner.end_color, '#F59A1E'),
      imageUrl: banner.image_url,
      sortOrder: String(banner.sort_order),
      isActive: banner.is_active,
    });
    setFormError(null);
    setActionError(null);
  }

  async function uploadBanner(files: File[]) {
    const file = files[0];
    if (!file || uploadBusy || saving || !form || form.bannerType !== 'image') return;
    setUploadBusy(true);
    setFormError(null);
    try {
      const url = await uploadImage(BANNER_BUCKET, file, 5);
      updateForm({ imageUrl: url });
    } catch (uploadError) {
      setFormError(friendlyError(uploadError));
    } finally {
      setUploadBusy(false);
    }
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    void uploadBanner(files);
  }

  const { dragActive: dropActive, dropZoneProps } = useFileDrop({
    disabled: uploadBusy || saving || !form || form.bannerType !== 'image',
    multiple: false,
    onFiles: (files) => void uploadBanner(files),
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !form) return;

    const isText = form.bannerType === 'text';
    const tag = form.tag.trim();
    const title = form.title.trim();

    if (isText) {
      if (!tag) {
        setFormError('Escribe la etiqueta (por ejemplo NUEVO, CLÁSICOS, POPULARES).');
        return;
      }
      if (!title) {
        setFormError('Escribe el título del banner.');
        return;
      }
    } else if (!form.imageUrl) {
      setFormError('Sube la imagen que se mostrará en el banner.');
      return;
    }

    const payload = {
      banner_type: form.bannerType,
      tag: isText ? tag : '',
      title: isText ? title : title || 'Banner de imagen',
      subtitle: isText ? form.subtitle.trim() : '',
      start_color: safeHex(form.startColor, '#F36B2E'),
      end_color: safeHex(form.endColor, '#F59A1E'),
      image_url: isText ? null : form.imageUrl,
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

  const isImageForm = form?.bannerType === 'image';

  return (
    <section className="panel">
      <div className="panel-toolbar">
        <p className="muted toolbar-text">
          Banners del carrusel de Inicio en la app. Elige si cada banner es de <strong>texto</strong>{' '}
          (etiqueta, título y subtítulo sobre un degradado) o <strong>solo imagen</strong> (la imagen
          sin texto encima). Solo se muestran los que estén activos; el orden menor aparece primero.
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
          {ordered.map((banner) => {
            const isImage = bannerTypeOf(banner) === 'image';
            return (
              <article className="banner-card" key={banner.id}>
                {isImage ? (
                  <div className="banner-preview has-image">
                    {banner.image_url ? (
                      <img
                        src={banner.image_url}
                        alt={banner.title || 'Banner de imagen'}
                        loading="lazy"
                      />
                    ) : (
                      <span>Sin imagen</span>
                    )}
                  </div>
                ) : (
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
                )}
                <div className="banner-meta">
                  {banner.is_active ? (
                    <span className="pill pill-ok">Activo</span>
                  ) : (
                    <span className="pill pill-off">Inactivo</span>
                  )}
                  <span className="muted small">
                    {isImage ? 'Solo imagen' : 'Texto'} · Orden {banner.sort_order}
                  </span>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => openEdit(banner)}
                    >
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
            );
          })}
        </div>
      )}

      {form && (
        <Modal
          title={form.id ? 'Editar banner' : 'Nuevo banner'}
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
                form="banner-form"
                className="btn btn-primary"
                disabled={saving || uploadBusy}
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

            {isImageForm ? (
              <div className="banner-preview has-image span-2">
                {form.imageUrl ? (
                  <img src={form.imageUrl} alt="Vista previa del banner" />
                ) : (
                  <span>Sin imagen todavía</span>
                )}
              </div>
            ) : (
              <div
                className="banner-preview span-2"
                style={{
                  background: `linear-gradient(120deg, ${safeHex(form.startColor, '#F36B2E')}, ${safeHex(form.endColor, '#F59A1E')})`,
                }}
              >
                <span className="banner-tag">{form.tag.trim() || 'ETIQUETA'}</span>
                <strong>{form.title.trim() || 'Título del banner'}</strong>
                <span className="banner-subtitle">
                  {form.subtitle.trim() || 'Subtítulo opcional'}
                </span>
              </div>
            )}

            <div className="field span-2">
              <span>Tipo de banner *</span>
              <div className="segmented" role="radiogroup" aria-label="Tipo de banner">
                <label
                  className={`segmented-option${form.bannerType === 'text' ? ' active' : ''}`}
                >
                  <input
                    type="radio"
                    name="banner-type"
                    checked={form.bannerType === 'text'}
                    onChange={() => updateForm({ bannerType: 'text' })}
                    disabled={saving || uploadBusy}
                  />
                  Texto
                </label>
                <label
                  className={`segmented-option${form.bannerType === 'image' ? ' active' : ''}`}
                >
                  <input
                    type="radio"
                    name="banner-type"
                    checked={form.bannerType === 'image'}
                    onChange={() => updateForm({ bannerType: 'image' })}
                    disabled={saving || uploadBusy}
                  />
                  Solo imagen
                </label>
              </div>
              <span className="hint">
                {isImageForm
                  ? 'Se muestra únicamente la imagen, sin texto encima.'
                  : 'Se muestra con etiqueta, título y subtítulo sobre un degradado de color.'}
              </span>
            </div>

            {isImageForm ? (
              <>
                <div className="field span-2">
                  <span>Imagen del banner *</span>
                  <div
                    className={`upload-row drop-zone${dropActive ? ' drag-active' : ''}`}
                    data-drop-label="Suelta la imagen aquí para subirla"
                    {...dropZoneProps}
                  >
                    {form.imageUrl ? (
                      <img
                        className="banner-upload-preview"
                        src={form.imageUrl}
                        alt="Vista previa de la imagen del banner"
                      />
                    ) : (
                      <div className="banner-upload-preview banner-upload-empty">Sin imagen</div>
                    )}
                    <div className="upload-actions">
                      <label
                        className={`btn btn-ghost file-btn${uploadBusy || saving ? ' disabled' : ''}`}
                      >
                        {uploadBusy
                          ? 'Subiendo...'
                          : form.imageUrl
                            ? 'Cambiar imagen'
                            : 'Subir imagen'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleFile}
                          disabled={uploadBusy || saving}
                          hidden
                        />
                      </label>
                      {form.imageUrl && (
                        <button
                          type="button"
                          className="btn btn-danger-ghost"
                          onClick={() => updateForm({ imageUrl: null })}
                          disabled={uploadBusy || saving}
                        >
                          Quitar imagen
                        </button>
                      )}
                      <span className="hint">
                        JPG, PNG o WebP (máx. 5 MB). Recomendado 1200×600 px (proporción 2:1): se
                        muestra a lo ancho del carrusel y se recorta si hace falta. También puedes
                        arrastrar y soltar la imagen en esta zona.
                      </span>
                    </div>
                  </div>
                </div>

                <label className="field">
                  <span>Nombre interno (opcional)</span>
                  <input
                    value={form.title}
                    onChange={(event) => updateForm({ title: event.target.value })}
                    maxLength={40}
                    placeholder="Solo para identificarlo en el dashboard"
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
              </>
            ) : (
              <>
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
                      onChange={(event) =>
                        updateForm({ startColor: event.target.value.toUpperCase() })
                      }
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
                      onChange={(event) =>
                        updateForm({ endColor: event.target.value.toUpperCase() })
                      }
                    />
                    <input
                      value={form.endColor}
                      onChange={(event) => updateForm({ endColor: event.target.value })}
                      maxLength={7}
                    />
                  </div>
                </label>
              </>
            )}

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
          message={`¿Seguro que quieres eliminar el banner «${deleting.title || 'Banner de imagen'}»? Dejará de mostrarse en la app.`}
          busy={deleteBusy}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  );
}
