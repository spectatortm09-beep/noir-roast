import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { CartProvider } from './context/CartContext';
import App from './App';
import './index.css';

// В Chrome/Firefox/Edge/Yandex на iOS WebKit отдаёт ненулевой safe-area-inset-top
// даже при наличии верхней адресной строки — сбрасываем лишний отступ сверху.
if (
  typeof navigator !== 'undefined' &&
  /CriOS|FxiOS|EdgiOS|YaBrowser/i.test(navigator.userAgent)
) {
  document.documentElement.classList.add('ios-top-bar');
}

// Регистрация Service Worker только в production-сборке (чтобы не мешать Vite HMR)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <CartProvider>
        <App />
      </CartProvider>
    </BrowserRouter>
  </React.StrictMode>
);
