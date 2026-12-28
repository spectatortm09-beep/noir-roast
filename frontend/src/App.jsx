import React, { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { api } from './api/client';
import { applyAccentTheme } from './utils/theme';
import GuestMenuPage from './pages/GuestMenuPage';

// Тяжёлые разделы грузим лениво, чтобы гость на телефоне качал минимум JS
const OrderTrackerPage = lazy(() => import('./pages/OrderTrackerPage'));
const StaffPage = lazy(() => import('./pages/StaffPage'));
const OwnerAdminPage = lazy(() => import('./pages/OwnerAdminPage'));

function PageFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0A0A0A] text-[13px] text-white/45">
      Загрузка...
    </div>
  );
}

export default function App() {
  useEffect(() => {
    api
      .getSettings()
      .then((settings) => {
        if (settings?.accent_color) {
          applyAccentTheme(settings.accent_color);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<GuestMenuPage />} />
          <Route path="/order/:orderNumber" element={<OrderTrackerPage />} />
          <Route path="/staff" element={<StaffPage />} />
          <Route path="/admin" element={<OwnerAdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </MotionConfig>
  );
}
