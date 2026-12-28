import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';

const DISMISS_KEY = 'noir_roast_pwa_banner_dismissed_v1';

function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isIosSafari() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|YaBrowser|OPiOS/i.test(ua);
  return isIos && !isOtherIosBrowser;
}

export default function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (dismissed || isRunningStandalone()) return undefined;

    if (isIosSafari()) {
      setShowIosHint(true);
      return undefined;
    }

    const onBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIosHint(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [dismissed]);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      await deferredPrompt.userChoice;
    } catch {
      // ignore
    }
    setDeferredPrompt(null);
  };

  if (dismissed || isRunningStandalone()) return null;
  if (!deferredPrompt && !showIosHint) return null;

  return (
    <div className="relative rounded-[20px] border border-white/[0.08] bg-[#141417] p-3.5 text-left">
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Скрыть"
        className="absolute right-2.5 top-2.5 rounded-full p-1 text-white/35 hover:bg-white/10 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>

      <div className="flex items-start gap-3 pr-5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent-soft">
          <Smartphone className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-bold text-white">Добавить NOIR ROAST на экран</div>
          {deferredPrompt ? (
            <>
              <p className="mt-0.5 text-[11.5px] leading-snug text-white/50">
                Открывай меню в один тап — без вкладок и рамок браузера.
              </p>
              <button
                type="button"
                onClick={handleInstall}
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-[12px] font-bold text-accent-fg transition hover:bg-accent-hover active:scale-95"
              >
                <Download className="h-3.5 w-3.5" />
                Установить
              </button>
            </>
          ) : (
            <p className="mt-0.5 text-[11.5px] leading-snug text-white/55">
              В Safari нажми{' '}
              <span className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 font-semibold text-white">
                <Share className="h-3 w-3" /> Поделиться
              </span>{' '}
              → <strong className="text-white">«На экран Домой»</strong> — откроется как
              приложение.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
