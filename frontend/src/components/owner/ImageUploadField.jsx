import React, { useRef, useState } from 'react';
import { CheckCircle2, ImagePlus, Loader2, X } from 'lucide-react';
import { ownerApi } from '../../api/ownerClient';

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const ALLOWED_MIME_RE = /^image\/(jpeg|png|webp|gif|avif|heic|heif)$/i;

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

    if (file.type && !ALLOWED_MIME_RE.test(file.type)) {
      setError('Поддерживаются только изображения (JPG, PNG, WebP, GIF, AVIF, HEIC).');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Файл больше 12 МБ. Выбери фото поменьше.');
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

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

  const handleClear = () => {
    setMeta(null);
    setError('');
    onChange('');
  };

  return (
    <div className="space-y-1.5">
      {label && <label className="block text-[12px] text-white/55">{label}</label>}
      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
        <div className="relative min-w-0 flex-1">
          <input
            type="text"
            value={value || ''}
            onChange={(e) => {
              setMeta(null);
              setError('');
              onChange(e.target.value);
            }}
            placeholder={placeholder}
            className="h-10 w-full rounded-xl border border-white/[0.12] bg-[#161618] pl-3 pr-9 text-[13px] text-white placeholder:text-white/40 focus:border-accent focus:outline-none"
          />
          {value && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Очистить URL фото"
              className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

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
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium tabular-nums text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Сжато в WebP · {meta.width}×{meta.height} · {meta.size_kb} КБ
        </div>
      )}

      {error && <div className="text-[11.5px] text-rose-300">{error}</div>}
    </div>
  );
}
