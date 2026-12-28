import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { AlertTriangle, Download, Printer, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function renderTableCardDataUrl({ tableNumber, cafeName, baseUrl, dark }) {
  const url = `${baseUrl}/?table=${tableNumber}`;
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, url, {
    width: 420,
    margin: 2,
    color: {
      dark: '#0A0A0A',
      light: '#FFFFFF',
    },
    errorCorrectionLevel: 'M',
  });

  const width = 600;
  const height = 760;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Фон
  ctx.fillStyle = dark ? '#0A0A0A' : '#FFFFFF';
  drawRoundedRect(ctx, 0, 0, width, height, 40);
  ctx.fill();

  // Тонкая рамка
  ctx.strokeStyle = dark ? 'rgba(255,255,255,0.16)' : 'rgba(10,10,10,0.14)';
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 14, 14, width - 28, height - 28, 32);
  ctx.stroke();

  // Фирменная акцентная полоска сверху
  const accentColor =
    typeof window !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2962FF'
      : '#2962FF';
  ctx.fillStyle = accentColor;
  drawRoundedRect(ctx, width / 2 - 44, 42, 88, 6, 3);
  ctx.fill();

  // Название кофейни
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.72)' : 'rgba(10,10,10,0.65)';
  ctx.font = '700 28px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(cafeName || 'NOIR ROAST').toUpperCase(), width / 2, 92);

  // Крупный номер стола
  ctx.fillStyle = dark ? '#FFFFFF' : '#0A0A0A';
  ctx.font = '800 54px Inter, Arial, sans-serif';
  ctx.fillText(`СТОЛ №${tableNumber}`, width / 2, 154);

  // Белая подложка под QR
  const qrSize = 400;
  const qrX = (width - qrSize) / 2;
  const qrY = 190;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 26);
  ctx.fill();
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

  // Подпись
  ctx.fillStyle = dark ? '#FFFFFF' : '#0A0A0A';
  ctx.font = '700 26px Inter, Arial, sans-serif';
  ctx.fillText('Сканируй, чтобы заказать', width / 2, 668);

  ctx.fillStyle = dark ? 'rgba(255,255,255,0.5)' : 'rgba(10,10,10,0.52)';
  ctx.font = '500 20px Inter, Arial, sans-serif';
  ctx.fillText(url.replace(/^https?:\/\//, ''), width / 2, 706);

  return canvas.toDataURL('image/png');
}

export default function TableQrModal({
  open,
  tableCount = 10,
  cafeName = 'NOIR ROAST',
  isDirtyTableCount = false,
  onClose,
}) {
  const [darkTheme, setDarkTheme] = useState(false);
  const [cards, setCards] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printNotice, setPrintNotice] = useState('');

  const count = Math.max(1, Math.min(100, Number(tableCount) || 10));
  const baseUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://noir-roast.makreev.ru';

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setGenerating(true);
    setPrintNotice('');

    (async () => {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        try {
          await document.fonts.ready;
        } catch {
          // ignore
        }
      }
      const list = [];
      for (let i = 1; i <= count; i++) {
        const dataUrl = await renderTableCardDataUrl({
          tableNumber: i,
          cafeName,
          baseUrl,
          dark: darkTheme,
        });
        if (cancelled) return;
        list.push({ num: i, dataUrl });
      }
      if (!cancelled) {
        setCards(list);
        setGenerating(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, count, cafeName, baseUrl, darkTheme]);

  const handleDownloadOne = (card) => {
    const a = document.createElement('a');
    a.href = card.dataUrl;
    a.download = `NOIR_ROAST_table_${card.num}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handlePrintAll = async () => {
    setPrintNotice('');
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      setPrintNotice('Браузер заблокировал окно печати. Разреши всплывающие окна и попробуй снова.');
      return;
    }

    setPrinting(true);
    try {
      // Всегда печатаем лист A4 в светлой теме, чтобы не выжигать тонер
      let printableCards = cards;
      if (darkTheme) {
        if (document.fonts?.ready) {
          try {
            await document.fonts.ready;
          } catch {
            // ignore
          }
        }
        printableCards = [];
        for (let i = 1; i <= count; i++) {
          const dataUrl = await renderTableCardDataUrl({
            tableNumber: i,
            cafeName,
            baseUrl,
            dark: false,
          });
          printableCards.push({ num: i, dataUrl });
        }
      }

      const doc = win.document;
      doc.open();
      doc.write('<!doctype html><html lang="ru"><head><meta charset="utf-8" /></head><body></body></html>');
      doc.close();

      doc.title = `QR-коды столов — ${String(cafeName || 'NOIR ROAST')}`;

      const styleEl = doc.createElement('style');
      styleEl.textContent = `
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: Inter, Arial, sans-serif; background: #fff; padding: 12mm; }
        .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8mm; }
        .card { page-break-inside: avoid; break-inside: avoid; }
        .card img { width: 100%; height: auto; display: block; border-radius: 12px; }
        @media print { body { padding: 6mm; } }
      `;
      doc.head.appendChild(styleEl);

      const grid = doc.createElement('div');
      grid.className = 'grid';
      printableCards.forEach((c) => {
        const cardEl = doc.createElement('div');
        cardEl.className = 'card';
        const img = doc.createElement('img');
        img.src = c.dataUrl;
        img.alt = `Стол ${c.num}`;
        cardEl.appendChild(img);
        grid.appendChild(cardEl);
      });
      doc.body.appendChild(grid);

      if (darkTheme) {
        setPrintNotice('Для экономии тонера лист A4 подготовлен в светлой теме.');
      }

      win.setTimeout(() => {
        win.focus();
        win.print();
      }, 250);
    } finally {
      setPrinting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="table-qr-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="relative z-10 flex h-[92dvh] w-full max-w-[920px] flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-[#101012] shadow-2xl sm:h-[88vh] sm:rounded-[28px]"
          >
            {/* Шапка */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
              <div>
                <h2 id="table-qr-title" className="text-[19px] font-extrabold text-white">
                  QR-коды столов (1–{count})
                </h2>
                <p className="text-[12px] text-white/50">
                  Ведут на {baseUrl}/?table=N — стол выбирается в корзине сам
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть окно QR-кодов"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#161618] text-white/75 transition hover:text-white active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Панель инструментов */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] bg-[#141416] px-5 py-3">
              <div className="flex rounded-full bg-[#0E0E10] p-1 text-[12px] font-semibold">
                <button
                  type="button"
                  onClick={() => setDarkTheme(false)}
                  className={`rounded-full px-3.5 py-1.5 transition ${
                    !darkTheme ? 'bg-white text-[#0A0A0A]' : 'text-white/60 hover:text-white'
                  }`}
                >
                  Светлая (печать)
                </button>
                <button
                  type="button"
                  onClick={() => setDarkTheme(true)}
                  className={`rounded-full px-3.5 py-1.5 transition ${
                    darkTheme ? 'bg-accent text-accent-fg' : 'text-white/60 hover:text-white'
                  }`}
                >
                  Тёмная
                </button>
              </div>

              <button
                type="button"
                disabled={generating || printing || cards.length === 0}
                onClick={handlePrintAll}
                className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2 text-[13px] font-bold text-accent-fg hover:bg-accent-hover disabled:opacity-50"
              >
                <Printer className="h-4 w-4" />
                {printing ? 'Готовим лист...' : 'Печать листа (A4)'}
              </button>
            </div>

            {(isDirtyTableCount || printNotice) && (
              <div className="space-y-2 border-b border-white/[0.06] bg-[#141416] px-5 py-2.5">
                {isDirtyTableCount && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      Количество столов изменено, но ещё не сохранено — нажми «Сохранить настройки»,
                      чтобы гости видели актуальный список столов.
                    </span>
                  </div>
                )}
                {printNotice && (
                  <div className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-[12px] text-white/80">
                    {printNotice}
                  </div>
                )}
              </div>
            )}

            {/* Сетка QR-карточек */}
            <div className="no-scrollbar pb-safe-4 flex-1 overflow-y-auto p-5">
              {generating ? (
                <div className="flex h-48 items-center justify-center text-[13.5px] text-white/50">
                  Генерируем QR-коды для {count} столов...
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                  {cards.map((card) => (
                    <div
                      key={card.num}
                      className="flex flex-col items-center rounded-[20px] border border-white/[0.08] bg-[#161618] p-2.5"
                    >
                      <img
                        src={card.dataUrl}
                        alt={`QR стол ${card.num}`}
                        className="w-full rounded-[14px]"
                      />
                      <button
                        type="button"
                        onClick={() => handleDownloadOne(card)}
                        className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-white/[0.12] bg-[#0E0E10] py-1.5 text-[12px] font-semibold tabular-nums text-white/85 hover:border-accent/50 hover:text-white"
                      >
                        <Download className="h-3.5 w-3.5" />
                        PNG · №{card.num}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
