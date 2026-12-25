import React, { useRef, useState } from 'react';
import { CheckCircle2, ImagePlus, Loader2 } from 'lucide-react';
import { ownerApi } from '../../api/ownerClient';

export default function ImageUploadField({
  value,
  onChange,
  kind = 'product',
  label = 'Фото',
  placeholder = 'https://... или загрузи с телефона',
}) {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [meta, setMeta] = useState(null); // { width, height, size_kb }
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    setMeta(null);
    try {
      const res = await ownerApi.uploadImage(file, kind);
      onChange(res.url);
      setMeta({ width: res.width, height: res.height, size_kb: res.size_kb });
    } catch (err) {
      setError(err.message || 'Не удалось загрузить фото.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-1.5">
      {label && <label className="block text-[12px] text-white/55">{label}</label>}
      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
        <input
          type="text"
          value={value || ''}
          onChange={(e) => {
            setMeta(null);
            onChange(e.target.value);
          }}
          placeholder={placeholder}
          className="h-10 min-w-0 flex-1 rounded-xl border border-white/12 bg-[#161618] px-3 text-[13px] text-white placeholder:text-white/30 focus:border-accent focus:outline-none"
        />

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />

        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-accent/45 bg-accent/15 px-3.5 text-[12.5px] font-bold text-accent-soft transition hover:bg-accent/25 active:scale-95 disabled:opacity-50"
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Сжимаем...
            </>
          ) : (
            <>
              <ImagePlus className="h-4 w-4" />
              С телефона / ПК
            </>
          )}
        </button>
      </div>

      {meta && (
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Сжато в WebP · {meta.width}×{meta.height} · {meta.size_kb} КБ
        </div>
      )}

      {error && <div className="text-[11.5px] text-rose-300">{error}</div>}
    </div>
  );
}
