const SITE_URL = (
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_SITE_URL) ||
  'https://noir-roast.makreev.ru'
).replace(/\/+$/, '');

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const DAY_TO_SCHEMA = {
  Пн: 'Monday',
  Вт: 'Tuesday',
  Ср: 'Wednesday',
  Чт: 'Thursday',
  Пт: 'Friday',
  Сб: 'Saturday',
  Вс: 'Sunday',
};

function normalizePath(path) {
  const raw = String(path || '/').split('?')[0].split('#')[0].trim();
  if (!raw || raw === '/') return '/';
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`;
  return withSlash.replace(/\/{2,}/g, '/');
}

function upsertMeta(attr, key, content) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href) {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function removeCanonical() {
  if (typeof document === 'undefined') return;
  const link = document.head.querySelector('link[rel="canonical"]');
  if (link) link.remove();
}

export function applyPageSeo({
  title,
  description,
  robots = 'index, follow',
  canonicalPath = '/',
} = {}) {
  if (typeof document === 'undefined') return;

  const isNoIndex = String(robots).toLowerCase().includes('noindex');
  const safePath = normalizePath(canonicalPath);
  const pageUrl = `${SITE_URL}${safePath}`;

  if (title) {
    document.title = title;
    upsertMeta('property', 'og:title', title);
    upsertMeta('name', 'twitter:title', title);
  }

  if (description) {
    upsertMeta('name', 'description', description);
    upsertMeta('property', 'og:description', description);
    upsertMeta('name', 'twitter:description', description);
  }

  upsertMeta('property', 'og:url', pageUrl);
  upsertMeta('name', 'robots', robots);

  if (isNoIndex) {
    removeCanonical();
  } else {
    upsertCanonical(pageUrl);
  }
}

export function updateCafeJsonLd(settings) {
  if (typeof document === 'undefined' || !settings) return;
  const scriptId = 'cafe-jsonld';
  let script = document.getElementById(scriptId);
  if (!script) {
    script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }

  const name = settings.name || 'NOIR ROAST';
  const streetAddress = settings.address || 'ул. Центральная, 14';
  const city = String(settings.city || '').trim();
  const phone = String(settings.phone || settings.telephone || '').trim();
  const fullAddress =
    city && !streetAddress.toLowerCase().includes(city.toLowerCase())
      ? `${city}, ${streetAddress}`
      : streetAddress;

  const opens = String(settings.open_time || '08:00').trim();
  const closes = String(settings.close_time || '22:00').trim();
  const days = Array.isArray(settings.work_days)
    ? settings.work_days
    : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const schemaDays = days.map((d) => DAY_TO_SCHEMA[d]).filter(Boolean);

  const sameAs = [
    settings.yandex_maps_url,
    settings.dgis_url,
    settings.telegram_url,
    settings.instagram_url,
    settings.vk_url,
    settings.website_url,
  ].filter(Boolean);

  const addressObj = {
    '@type': 'PostalAddress',
    streetAddress,
    addressCountry: 'RU',
  };
  if (city) {
    addressObj.addressLocality = city;
  }

  const payload = {
    '@context': 'https://schema.org',
    '@type': 'CafeOrCoffeeShop',
    name,
    description: `${name} (${fullAddress}) — спешелти кофейня: авторский кофе, матча, выпечка и комбо. Онлайн-заказ к столу или с собой без очереди.`,
    url: `${SITE_URL}/`,
    image: `${SITE_URL}/og-image.jpg`,
    priceRange: '₽₽',
    servesCuisine: ['Coffee', 'Specialty Coffee', 'Bakery', 'Desserts'],
    address: addressObj,
    hasMenu: `${SITE_URL}/`,
    acceptsReservations: false,
  };

  if (phone) {
    payload.telephone = phone;
  }

  if (schemaDays.length > 0 && TIME_RE.test(opens) && TIME_RE.test(closes) && opens < closes) {
    payload.openingHoursSpecification = [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: schemaDays,
        opens,
        closes,
      },
    ];
  }

  if (sameAs.length > 0) {
    payload.sameAs = sameAs;
  }

  script.textContent = JSON.stringify(payload).replace(/</g, '\\u003c');
}
