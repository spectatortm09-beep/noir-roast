const SITE_URL =
  typeof window !== 'undefined' ? window.location.origin : 'https://noir-roast.makreev.ru';

const DAY_TO_SCHEMA = {
  Пн: 'Monday',
  Вт: 'Tuesday',
  Ср: 'Wednesday',
  Чт: 'Thursday',
  Пт: 'Friday',
  Сб: 'Saturday',
  Вс: 'Sunday',
};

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

export function applyPageSeo({
  title,
  description,
  robots = 'index, follow',
  canonicalPath = '/',
} = {}) {
  if (typeof document === 'undefined') return;
  if (title) document.title = title;
  if (description) {
    upsertMeta('name', 'description', description);
    upsertMeta('property', 'og:title', title || document.title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('name', 'twitter:title', title || document.title);
    upsertMeta('name', 'twitter:description', description);
  }
  upsertMeta('name', 'robots', robots);
  upsertCanonical(`${SITE_URL}${canonicalPath}`);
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
  const opens = settings.open_time || '08:00';
  const closes = settings.close_time || '22:00';
  const days = Array.isArray(settings.work_days) ? settings.work_days : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const schemaDays = days.map((d) => DAY_TO_SCHEMA[d]).filter(Boolean);

  const sameAs = [
    settings.yandex_maps_url,
    settings.dgis_url,
    settings.telegram_url,
    settings.instagram_url,
    settings.vk_url,
    settings.website_url,
  ].filter(Boolean);

  const payload = {
    '@context': 'https://schema.org',
    '@type': 'CafeOrCoffeeShop',
    name,
    description: `${name} — спешелти кофейня (${streetAddress}). Онлайн-заказ кофе с собой и к столу, авторские напитки, десерты и комбо.`,
    url: `${SITE_URL}/`,
    image: `${SITE_URL}/og-image.jpg`,
    priceRange: '₽₽',
    servesCuisine: ['Coffee', 'Specialty Coffee', 'Bakery', 'Desserts'],
    address: {
      '@type': 'PostalAddress',
      streetAddress,
      addressCountry: 'RU',
    },
    hasMenu: `${SITE_URL}/`,
    acceptsReservations: 'False',
  };

  if (schemaDays.length > 0) {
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

  script.textContent = JSON.stringify(payload);
}
