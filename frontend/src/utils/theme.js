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

export function applyAccentTheme(hex = '#2962FF') {
  if (typeof document === 'undefined') return;
  const base = hexToRgb(hex) || { r: 41, g: 98, b: 255 };
  const soft = mixRgb(base, { r: 255, g: 255, b: 255 }, 0.42);
  const deep = mixRgb(base, { r: 0, g: 0, b: 0 }, 0.18);
  const hover = mixRgb(base, { r: 255, g: 255, b: 255 }, 0.12);

  const root = document.documentElement;
  root.style.setProperty('--accent', `rgb(${base.r} ${base.g} ${base.b})`);
  root.style.setProperty('--accent-rgb', `${base.r} ${base.g} ${base.b}`);
  root.style.setProperty('--accent-soft-rgb', `${soft.r} ${soft.g} ${soft.b}`);
  root.style.setProperty('--accent-deep-rgb', `${deep.r} ${deep.g} ${deep.b}`);
  root.style.setProperty('--accent-hover-rgb', `${hover.r} ${hover.g} ${hover.b}`);
  root.style.setProperty('--accent-glow', `rgba(${base.r}, ${base.g}, ${base.b}, 0.42)`);
  root.style.setProperty('--accent-glow-soft', `rgba(${base.r}, ${base.g}, ${base.b}, 0.22)`);
}
