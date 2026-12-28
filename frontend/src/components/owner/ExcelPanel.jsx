import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { ownerApi } from '../../api/ownerClient';

export default function ExcelPanel({ onImported }) {
  const fileInputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [mode, setMode] = useState('upsert');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  const handleExport = async () => {
    setExporting(true);
    setError('');
    try {
      await ownerApi.exportExcel();
    } catch (err) {
      setError(err.message || 'Ошибка при экспорте.');
    } finally {
      setExporting(false);
    }
  };

  const acceptFile = (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setError('Нужен файл формата .xlsx (Excel).');
      return;
    }
    setError('');
    setReport(null);
    setConfirmReplace(false);
    setSelectedFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    acceptFile(file);
  };

  const handleDropzoneKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInputRef.current?.click();
    }
  };

  const handleImport = async () => {
    if (!selectedFile || importing) return;
    if (mode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }
    setConfirmReplace(false);
    setImporting(true);
    setError('');
    setReport(null);
    try {
      const result = await ownerApi.importExcel(selectedFile, mode);
      setReport(result);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onImported?.();
    } catch (err) {
      setError(err.message || 'Не удалось импортировать файл.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* Блок экспорта */}
      <div className="flex flex-col justify-between rounded-[24px] border border-white/[0.08] bg-[#161618] p-6">
        <div>
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300">
            <FileSpreadsheet className="h-6 w-6" />
          </div>
          <h2 className="text-[20px] font-extrabold text-white">Экспорт меню в Excel</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-white/55">
            Выгружает всё актуальное меню в один файл <strong className="text-white">.xlsx</strong> с
            тремя листами: <strong className="text-white/85">Позиции</strong>,{' '}
            <strong className="text-white/85">Модификаторы</strong> и{' '}
            <strong className="text-white/85">Категории</strong>. Его же можно использовать как
            готовый шаблон для массового редактирования и обратного импорта.
          </p>

          <div className="mt-4 rounded-[16px] border border-white/[0.07] bg-[#0E0E10] p-4 text-[12.5px] text-white/60">
            <div className="mb-1.5 font-semibold text-white/85">Формат полей в таблице:</div>
            <ul className="space-y-1">
              <li>
                • Объёмы: <code className="text-accent-soft">250:0; 350:60; 450:110</code> (мл:доплата)
              </li>
              <li>
                • Модификаторы: <code className="text-accent-soft">Овсяное молоко; Соленая карамель</code>
              </li>
              <li>
                • Флаги: <code className="text-accent-soft">Да</code> /{' '}
                <code className="text-accent-soft">Нет</code>
              </li>
            </ul>
          </div>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={handleExport}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-emerald-500 py-3.5 text-[14.5px] font-bold text-[#052014] shadow-[0_8px_24px_rgba(16,185,129,0.28)] transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          {exporting ? 'Формируем файл...' : 'Скачать NOIR_ROAST_menu.xlsx'}
        </button>
      </div>

      {/* Блок импорта */}
      <div className="rounded-[24px] border border-white/[0.08] bg-[#161618] p-6">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent/20 text-accent-soft">
          <Upload className="h-6 w-6" />
        </div>
        <h2 className="text-[20px] font-extrabold text-white">Импорт меню из Excel</h2>
        <p className="mt-2 text-[13.5px] text-white/55">
          Загрузи отредактированный <strong className="text-white">.xlsx</strong> — новые категории,
          подкатегории, модификаторы и позиции подтянутся автоматически.
        </p>

        {/* Режим импорта */}
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-[16px] bg-[#0E0E10] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('upsert');
              setConfirmReplace(false);
            }}
            className={`rounded-xl py-2 text-[12.5px] font-semibold transition ${
              mode === 'upsert'
                ? 'bg-accent text-accent-fg'
                : 'text-white/55 hover:text-white'
            }`}
          >
            Обновить и добавить
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('replace');
              setConfirmReplace(false);
            }}
            className={`rounded-xl py-2 text-[12.5px] font-semibold transition ${
              mode === 'replace'
                ? 'bg-rose-500 text-white'
                : 'text-white/55 hover:text-white'
            }`}
          >
            Заменить все позиции
          </button>
        </div>

        {/* Drag & drop */}
        <div
          role="button"
          tabIndex={0}
          aria-label="Выбрать или перетащить Excel-файл (.xlsx) для импорта"
          onKeyDown={handleDropzoneKeyDown}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-[20px] border-2 border-dashed px-4 py-8 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            dragActive
              ? 'border-accent bg-accent/15'
              : selectedFile
              ? 'border-emerald-400/60 bg-emerald-500/10'
              : 'border-white/15 bg-[#0E0E10] hover:border-white/30'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            className="hidden"
            onChange={(e) => acceptFile(e.target.files?.[0])}
          />
          <FileSpreadsheet className="mb-2 h-8 w-8 text-white/45" />
          {selectedFile ? (
            <>
              <div className="text-[14px] font-bold text-emerald-300">{selectedFile.name}</div>
              <div className="mt-0.5 text-[12px] text-white/45">
                {(selectedFile.size / 1024).toFixed(1)} КБ · нажми, чтобы выбрать другой
              </div>
            </>
          ) : (
            <>
              <div className="text-[14px] font-semibold text-white">
                Перетащи .xlsx сюда или выбери файл
              </div>
              <div className="mt-1 text-[12px] text-white/50">
                Подойдёт выгруженный выше шаблон или свой файл с листом «Позиции»
              </div>
            </>
          )}
        </div>

        {mode === 'replace' && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              В режиме замены все позиции, которых нет в загруженном файле, будут удалены из меню.
            </span>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3.5 py-2.5 text-[13px] text-rose-200">
            {error}
          </div>
        )}

        {confirmReplace && mode === 'replace' ? (
          <div className="mt-4 rounded-[18px] border border-rose-500/40 bg-rose-500/10 p-3.5">
            <p className="text-[12.5px] font-medium leading-snug text-rose-100">
              Точно заменить всё меню файлом <strong>{selectedFile?.name}</strong>? Отсутствующие
              позиции будут удалены.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmReplace(false)}
                className="flex-1 rounded-full border border-white/15 bg-[#0E0E10] py-2.5 text-[13px] font-semibold text-white/80 hover:text-white"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={handleImport}
                className="flex-1 rounded-full bg-rose-500 py-2.5 text-[13px] font-bold text-white transition hover:bg-rose-400 active:scale-[0.98] disabled:opacity-50"
              >
                {importing ? 'Заменяем...' : 'Да, заменить'}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={!selectedFile || importing}
            onClick={handleImport}
            className={`mt-4 flex w-full items-center justify-center gap-2 rounded-full py-3.5 text-[14.5px] font-bold transition active:scale-[0.98] disabled:opacity-45 ${
              mode === 'replace'
                ? 'bg-rose-500 text-white hover:bg-rose-400'
                : 'bg-accent text-accent-fg shadow-[0_8px_24px_var(--accent-glow)] hover:bg-accent-hover'
            }`}
          >
            <Upload className="h-4 w-4" />
            {importing ? 'Импортируем...' : 'Загрузить и применить'}
          </button>
        )}

        {/* Отчёт */}
        {report && (
          <div className="mt-4 rounded-[18px] border border-emerald-400/35 bg-emerald-500/10 p-4 text-[13px]">
            <div className="mb-2 flex items-center gap-2 font-bold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Импорт завершён
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-white/80">
              <span>Позиций создано: <strong>{report.products_created}</strong></span>
              <span>Позиций обновлено: <strong>{report.products_updated}</strong></span>
              <span>Модиф. создано: <strong>{report.modifiers_created}</strong></span>
              <span>Модиф. обновлено: <strong>{report.modifiers_updated}</strong></span>
              <span>Категорий создано: <strong>{report.categories_created}</strong></span>
              {report.products_deleted > 0 && (
                <span className="text-rose-300">
                  Позиций удалено: <strong>{report.products_deleted}</strong>
                </span>
              )}
            </div>
            {report.errors?.length > 0 && (
              <div className="mt-3 rounded-xl bg-rose-500/15 p-2.5 text-[12px] text-rose-200">
                <div className="mb-1 font-semibold">Пропущенные строки ({report.errors.length}):</div>
                <ul className="space-y-0.5">
                  {report.errors.map((e, i) => (
                    <li key={i}>• {e}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
