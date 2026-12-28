import React from 'react';
import { Compass, ExternalLink, Globe, Instagram, MapPin, Send, Star } from 'lucide-react';

function normalizeUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw}`;
}

export function buildSocialItems(settings) {
  if (!settings) return [];
  return [
    { key: 'yandex_maps_url', label: 'Яндекс Карты', icon: MapPin, url: normalizeUrl(settings.yandex_maps_url) },
    { key: 'dgis_url', label: '2ГИС', icon: Compass, url: normalizeUrl(settings.dgis_url) },
    { key: 'telegram_url', label: 'Telegram', icon: Send, url: normalizeUrl(settings.telegram_url) },
    { key: 'instagram_url', label: 'Instagram', icon: Instagram, url: normalizeUrl(settings.instagram_url) },
    { key: 'vk_url', label: 'ВКонтакте', icon: Globe, url: normalizeUrl(settings.vk_url) },
    { key: 'website_url', label: 'Сайт', icon: Globe, url: normalizeUrl(settings.website_url) },
  ].filter((item) => Boolean(item.url));
}

export function ReviewPromptCard({ settings, compact = false }) {
  const reviewUrl = normalizeUrl(settings?.review_url);
  if (!reviewUrl) return null;

  const text =
    (settings?.review_text || '').trim() ||
    'Понравился кофе? Оставь пару строк — нам очень важно ✨';

  if (compact) {
    return (
      <div className="flex items-center justify-between gap-2.5 rounded-[16px] border border-accent/25 bg-accent/10 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/20 text-accent-soft">
            <Star className="h-3.5 w-3.5 fill-current" />
          </span>
          <p className="line-clamp-2 text-[12px] leading-snug text-white/80">{text}</p>
        </div>
        <a
          href={reviewUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-[11.5px] font-bold text-accent-fg transition hover:bg-accent-hover active:scale-95"
        >
          <span>Отзыв</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    );
  }

  return (
    <div className="rounded-[22px] border border-accent/30 bg-gradient-to-br from-accent/10 via-[#151519] to-[#141417] p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent-soft">
          <Star className="h-4 w-4 fill-current" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-snug text-white/80">{text}</p>
          <a
            href={reviewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-3.5 py-1.5 text-[12px] font-semibold text-accent-soft transition hover:bg-accent/25 active:scale-95"
          >
            <span>Оставить отзыв</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
}

export function SocialLinksRow({ settings }) {
  const items = buildSocialItems(settings);
  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <a
            key={item.key}
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#161618] px-3.5 py-2 text-[12px] font-medium text-white/80 transition hover:border-accent/50 hover:text-white active:scale-95"
          >
            <Icon className="h-3.5 w-3.5 text-accent-soft" />
            <span>{item.label}</span>
          </a>
        );
      })}
    </div>
  );
}
