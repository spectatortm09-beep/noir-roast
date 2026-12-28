export function optimizeImageUrl(url, width = 480, quality = 74) {
  if (!url || typeof url !== 'string') return url || '';
  if (!url.includes('images.unsplash.com/')) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set('auto', 'format');
    parsed.searchParams.set('fit', 'crop');
    parsed.searchParams.set('w', String(width));
    parsed.searchParams.set('q', String(quality));
    return parsed.toString();
  } catch {
    return url;
  }
}

export function formatPrice(value) {
  const num = Math.round(Number(value) || 0);
  return `${num.toLocaleString('ru-RU')} ₽`;
}

export function formatRelativeTime(isoString, nowMs = Date.now()) {
  const created = new Date(isoString).getTime();
  if (Number.isNaN(created)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - created) / 1000));
  if (diffSec < 45) return 'только что';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} мин назад`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} ч назад`;
  return new Date(isoString).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeShort(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function getPickupMeta(pickupTime, createdAt, nowMs = Date.now(), isFinished = false) {
  const text = String(pickupTime || 'Как можно скорее').trim();
  if (!text) return { label: 'Как можно скорее', overdue: false, urgent: false };

  const created = createdAt ? new Date(createdAt) : null;
  let targetMs = null;
  let hhmm = null;

  const clockMatch = text.match(/\b(\d{1,2}):(\d{2})\b/);
  const minMatch = text.match(/через\s+(\d+)\s*мин/i);

  if (clockMatch && created && !Number.isNaN(created.getTime())) {
    const h = Number(clockMatch[1]);
    const m = Number(clockMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      const target = new Date(created.getTime());
      target.setHours(h, m, 0, 0);
      // Учёт перехода через полночь
      if (target.getTime() < created.getTime() - 60 * 1000) {
        target.setDate(target.getDate() + 1);
      }
      targetMs = target.getTime();
      hhmm = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  } else if (minMatch && created && !Number.isNaN(created.getTime())) {
    const mins = Math.min(240, Math.max(0, Number(minMatch[1])));
    const target = new Date(created.getTime() + mins * 60 * 1000);
    targetMs = target.getTime();
    hhmm = target.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }

  if (!targetMs || !hhmm) {
    // Для «Как можно скорее» подсвечиваем длительное ожидание (>= 15 мин)
    if (!isFinished && created && !Number.isNaN(created.getTime())) {
      const waitMin = Math.floor(Math.max(0, nowMs - created.getTime()) / 60000);
      if (waitMin >= 20) {
        return {
          label: `${text} (ждёт ${waitMin} мин)`,
          overdue: true,
          urgent: true,
        };
      }
      if (waitMin >= 15) {
        return {
          label: `${text} (ждёт ${waitMin} мин)`,
          overdue: false,
          urgent: true,
        };
      }
    }
    return { label: text, overdue: false, urgent: false };
  }

  if (isFinished) {
    return { label: `к ${hhmm}`, overdue: false, urgent: false };
  }

  const diffSec = Math.round((targetMs - nowMs) / 1000);
  if (diffSec > 60) {
    const minsLeft = Math.ceil(diffSec / 60);
    return {
      label: `к ${hhmm} (осталось ${minsLeft} мин)`,
      overdue: false,
      urgent: minsLeft <= 5,
    };
  }
  if (diffSec > 0) {
    return { label: `к ${hhmm} (меньше 1 мин)`, overdue: false, urgent: true };
  }
  if (diffSec >= -59) {
    return { label: `к ${hhmm} (пора отдавать!)`, overdue: true, urgent: true };
  }
  const lateMins = Math.floor(Math.abs(diffSec) / 60);
  return {
    label: `к ${hhmm} (опоздание ${lateMins} мин)`,
    overdue: true,
    urgent: true,
  };
}

export function formatPickupLabel(pickupTime, createdAt, nowMs = Date.now(), isFinished = false) {
  return getPickupMeta(pickupTime, createdAt, nowMs, isFinished).label;
}

export function formatMacro(val) {
  const num = Number(val) || 0;
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

export function buildCartKey(productId, volumeMl, modifierIds) {
  const sortedMods = [...modifierIds].sort((a, b) => a - b).join(',');
  return `${productId}:${volumeMl ?? 'std'}:${sortedMods}`;
}

export function computeVolumeScale(volumeMl, availableVolumes) {
  if (!volumeMl || !availableVolumes || availableVolumes.length === 0) return 1;
  const baseMl = Number(availableVolumes[0].ml) || 250;
  return Number(volumeMl) / baseMl;
}
