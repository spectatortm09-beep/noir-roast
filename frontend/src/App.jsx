import React, { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api } from './api/client';
import { applyAccentTheme } from './utils/theme';
import GuestMenuPage from './pages/GuestMenuPage';
import OrderTrackerPage from './pages/OrderTrackerPage';
import StaffPage from './pages/StaffPage';
import OwnerAdminPage from './pages/OwnerAdminPage';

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
    <Routes>
      <Route path="/" element={<GuestMenuPage />} />
      <Route path="/order/:orderNumber" element={<OrderTrackerPage />} />
      <Route path="/staff" element={<StaffPage />} />
      <Route path="/admin" element={<OwnerAdminPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
