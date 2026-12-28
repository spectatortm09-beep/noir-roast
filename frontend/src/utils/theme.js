function hexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.trim().replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function mixRgb(a, b, t) {
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
  };
}

function srgbToLinear(channel) {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(rgb) {
  return (
    0.2126 * srgbToLinear(rgb.r) +
    0.7152 * srgbToLinear(rgb.g) +
    0.0722 * srgbToLinear(rgb.b)
  );
}

function contrastRatio(lumA, lumB) {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function applyAccentTheme(hex = '#2962FF') {
  if (typeof document === 'undefined') return;
  const base = hexToRgb(hex) || { r: 41, g: 98, b: 255 };
  const baseLum = relativeLuminance(base);

  // Для уже светлых оттенков не заливаем 42% белого — сохраняем насыщенность и читаемость
  const softMix = Math.max(0.14, 0.42 * (1 - baseLum * 0.72));
  const soft = mixRgb(base, { r: 255, g: 255, b: 255 }, softMix);
  const deep = mixRgb(base, { r: 0, g: 0, b: 0 }, baseLum < 0.08 ? 0.08 : 0.2);
  const hover =
    baseLum > 0.55
      ? mixRgb(base, { r: 0, g: 0, b: 0 }, 0.1)
      : mixRgb(base, { r: 255, g: 255, b: 255 }, 0.12);

  // Подбор контрастного текста на bg-accent по WCAG 2.1 (#0A0A0A vs #FFFFFF)
  const whiteLum = 1.0;
  const darkRgb = { r: 10, g: 10, b: 10 };
  const darkLum = relativeLuminance(darkRgb);
  const useDarkFg = contrastRatio(darkLum, baseLum) >= contrastRatio(whiteLum, baseLum);
  const fgRgb = useDarkFg ? darkRgb : { r: 255, g: 255, b: 255 };
  const fgHex = useDarkFg ? '#0A0A0A' : '#FFFFFF';

  const root = document.documentElement;
  root.style.setProperty('--accent', `rgb(${base.r} ${base.g} ${base.b})`);
  root.style.setProperty('--accent-rgb', `${base.r} ${base.g} ${base.b}`);
  root.style.setProperty('--accent-fg', fgHex);
  root.style.setProperty('--accent-fg-rgb', `${fgRgb.r} ${fgRgb.g} ${fgRgb.b}`);
  root.style.setProperty('--accent-soft-rgb', `${soft.r} ${soft.g} ${soft.b}`);
  root.style.setProperty('--accent-deep-rgb', `${deep.r} ${deep.g} ${deep.b}`);
  root.style.setProperty('--accent-hover-rgb', `${hover.r} ${hover.g} ${hover.b}`);
  root.style.setProperty('--accent-glow', `rgba(${base.r}, ${base.g}, ${base.b}, 0.42)`);
  root.style.setProperty('--accent-glow-soft', `rgba(${base.r}, ${base.g}, ${base.b}, 0.22)`);
}
