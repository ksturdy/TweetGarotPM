import React, { useState, useRef, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { projectPhotosApi, type ProjectPhoto } from '../../services/projectPhotos';

interface Props {
  projectId: number;
  mode: 'hero' | 'progress';
  selected: number[];
  max: number;
  onConfirm: (ids: number[]) => void;
  onClose: () => void;
}

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/heic', 'image/heif'];

export const PhotoPickerModal: React.FC<Props> = ({ projectId, mode, selected: initialSelected, max, onConfirm, onClose }) => {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<number[]>(initialSelected);
  const [tab, setTab] = useState<'all' | 'favorites'>('all');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [lightbox, setLightbox] = useState<ProjectPhoto | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const { data: photos = [], isLoading } = useQuery({
    queryKey: ['project-photos', projectId],
    queryFn: () => projectPhotosApi.getByProject(projectId).then(r => r.data),
  });

  const displayed = tab === 'favorites' ? photos.filter(p => p.is_favorite) : photos;

  const toggle = (id: number) => {
    setSelected(prev => {
      if (prev.includes(id)) return prev.filter(x => x !== id);
      if (prev.length >= max) return prev; // at limit — no-op; user must deselect first
      return [...prev, id];
    });
  };

  const handleFavorite = async (e: React.MouseEvent, photo: ProjectPhoto) => {
    e.stopPropagation();
    setTogglingId(photo.id);
    try {
      await projectPhotosApi.toggleFavorite(photo.id);
      qc.setQueryData<ProjectPhoto[]>(['project-photos', projectId], old =>
        (old ?? []).map(p => p.id === photo.id ? { ...p, is_favorite: !p.is_favorite } : p)
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploadError(null);
    setUploading(true);

    const newIds: number[] = [];
    for (const file of files) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        setUploadError(`${file.name} is not a supported image type.`);
        continue;
      }
      try {
        const { data } = await projectPhotosApi.upload(projectId, file, { caption: '', tags: '' });
        newIds.push(data.id);
        // Add to query cache
        qc.setQueryData<ProjectPhoto[]>(['project-photos', projectId], old => [data, ...(old ?? [])]);
      } catch {
        setUploadError(`Failed to upload ${file.name}.`);
      }
    }

    // Auto-select newly uploaded photos (up to remaining slots)
    setSelected(prev => {
      const remaining = max - prev.length;
      return [...prev, ...newIds.slice(0, remaining)];
    });

    setUploading(false);
    if (uploadRef.current) uploadRef.current.value = '';
  }, [projectId, max, qc]);

  const modeLabel = mode === 'hero' ? 'Cover Hero Images' : 'Progress Photos';
  const modeColor = mode === 'hero' ? '#f97316' : '#3b82f6';

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, backdropFilter: 'blur(2px)' }}
      />

      {/* Modal */}
      <div style={{
        position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
        width: 'min(900px, 95vw)', maxHeight: '90vh', background: '#fff', borderRadius: 12,
        zIndex: 1001, display: 'flex', flexDirection: 'column', overflow: 'hidden',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      }}>
        {/* Header */}
        <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '1rem', color: '#0f172a' }}>Select {modeLabel}</div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
              {selected.length} of {max} selected
              {mode === 'hero' ? ' — displayed on the front cover of the report' : ' — included in the Progress Photos section'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input ref={uploadRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={handleUpload} />
            <button
              onClick={() => uploadRef.current?.click()}
              disabled={uploading}
              style={{ padding: '7px 14px', border: '1px solid #e2e8f0', borderRadius: 7, cursor: uploading ? 'default' : 'pointer', fontSize: '0.825rem', fontWeight: 500, background: '#f8fafc', color: '#374151', display: 'flex', alignItems: 'center', gap: 6 }}
            >
              {uploading ? 'Uploading…' : '↑ Upload New'}
            </button>
            <button
              onClick={() => onConfirm(selected)}
              style={{ padding: '7px 18px', background: modeColor, color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', fontSize: '0.875rem', fontWeight: 600 }}
            >
              Done
            </button>
            <button
              onClick={onClose}
              style={{ width: 32, height: 32, border: '1px solid #e2e8f0', borderRadius: 7, cursor: 'pointer', background: '#f8fafc', color: '#64748b', fontSize: '1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >×</button>
          </div>
        </div>

        {/* Tabs */}
        <div style={{ padding: '0.625rem 1.25rem 0', borderBottom: '1px solid #f1f5f9', display: 'flex', gap: 4, flexShrink: 0 }}>
          {(['all', 'favorites'] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              style={{
                padding: '6px 14px', borderRadius: '6px 6px 0 0', border: 'none', cursor: 'pointer', fontSize: '0.825rem', fontWeight: 500,
                background: tab === t ? '#fff' : 'transparent',
                color: tab === t ? '#0f172a' : '#64748b',
                borderBottom: tab === t ? `2px solid ${modeColor}` : '2px solid transparent',
              }}
            >
              {t === 'all' ? `All Photos (${photos.length})` : `★ Favorites (${photos.filter(p => p.is_favorite).length})`}
            </button>
          ))}
        </div>

        {/* Error */}
        {uploadError && (
          <div style={{ margin: '0.5rem 1.25rem 0', padding: '0.5rem 0.75rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, fontSize: '0.8rem', color: '#dc2626', flexShrink: 0 }}>
            {uploadError}
          </div>
        )}

        {/* Grid */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1rem 1.25rem' }}>
          {isLoading ? (
            <div style={{ textAlign: 'center', color: '#94a3b8', padding: '3rem' }}>Loading photos…</div>
          ) : displayed.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#94a3b8', padding: '3rem' }}>
              {tab === 'favorites' ? 'No favorites yet — click ★ on any photo to mark it.' : 'No photos uploaded yet. Click "Upload New" to add photos.'}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
              {displayed.map(photo => {
                const isSelected = selected.includes(photo.id);
                const atLimit = selected.length >= max && !isSelected;
                const selIdx = selected.indexOf(photo.id);
                return (
                  <div
                    key={photo.id}
                    onClick={() => !atLimit && toggle(photo.id)}
                    style={{
                      position: 'relative', borderRadius: 8, overflow: 'hidden', cursor: atLimit ? 'not-allowed' : 'pointer',
                      border: `2px solid ${isSelected ? modeColor : '#e2e8f0'}`,
                      opacity: atLimit ? 0.5 : 1,
                      transition: 'border-color 0.1s, opacity 0.1s',
                    }}
                  >
                    <img
                      src={photo.thumb_url ?? photo.feed_url ?? photo.url}
                      alt={photo.caption || photo.file_name}
                      style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover', display: 'block' }}
                    />

                    {/* Selection badge */}
                    {isSelected && (
                      <div style={{
                        position: 'absolute', top: 6, left: 6, width: 22, height: 22, borderRadius: '50%',
                        background: modeColor, color: '#fff', fontSize: '0.7rem', fontWeight: 700,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                      }}>
                        {selIdx + 1}
                      </div>
                    )}

                    {/* Favorite star */}
                    <button
                      onClick={e => handleFavorite(e, photo)}
                      disabled={togglingId === photo.id}
                      title={photo.is_favorite ? 'Remove from favorites' : 'Mark as favorite'}
                      style={{
                        position: 'absolute', top: 5, right: 5, width: 26, height: 26, borderRadius: '50%',
                        background: photo.is_favorite ? '#f59e0b' : 'rgba(0,0,0,0.45)', border: 'none', cursor: 'pointer',
                        color: '#fff', fontSize: '0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        transition: 'background 0.15s',
                      }}
                    >★</button>

                    {/* Expand icon */}
                    <button
                      onClick={e => { e.stopPropagation(); setLightbox(photo); }}
                      title="View full size"
                      style={{
                        position: 'absolute', bottom: 5, right: 5, width: 22, height: 22, borderRadius: 4,
                        background: 'rgba(0,0,0,0.45)', border: 'none', cursor: 'pointer',
                        color: '#fff', fontSize: '0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                    >⤢</button>

                    {/* Caption */}
                    {photo.caption && (
                      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'linear-gradient(transparent, rgba(0,0,0,0.65))', padding: '1rem 6px 5px', fontSize: '0.65rem', color: '#fff', lineHeight: 1.3 }}>
                        {photo.caption}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer — selected strip */}
        {selected.length > 0 && (
          <div style={{ padding: '0.625rem 1.25rem', borderTop: '1px solid #f1f5f9', background: '#f8fafc', display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0, overflowX: 'auto' }}>
            <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' }}>Selected:</span>
            {selected.map((id, idx) => {
              const photo = photos.find(p => p.id === id);
              if (!photo) return null;
              return (
                <div key={id} style={{ position: 'relative', flexShrink: 0 }}>
                  <img src={photo.thumb_url ?? photo.url} alt="" style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 5, border: `2px solid ${modeColor}` }} />
                  <div style={{ position: 'absolute', top: -5, left: -5, width: 16, height: 16, borderRadius: '50%', background: modeColor, color: '#fff', fontSize: '0.6rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{idx + 1}</div>
                  <button
                    onClick={() => toggle(id)}
                    style={{ position: 'absolute', top: -5, right: -5, width: 16, height: 16, borderRadius: '50%', background: '#ef4444', border: 'none', cursor: 'pointer', color: '#fff', fontSize: '0.6rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >×</button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lightbox */}
      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)', zIndex: 1002, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <img src={lightbox.url} alt={lightbox.caption} style={{ maxWidth: '90vw', maxHeight: '90vh', objectFit: 'contain', borderRadius: 4 }} />
          {lightbox.caption && (
            <div style={{ position: 'absolute', bottom: 24, left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,0.7)', color: '#fff', padding: '6px 16px', borderRadius: 20, fontSize: '0.85rem' }}>
              {lightbox.caption}
            </div>
          )}
        </div>
      )}
    </>
  );
};
