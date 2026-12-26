function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function subscribeOrdersToPush(orderNumbers) {
  if (!isPushSupported()) {
    throw new Error(
      'Уведомления недоступны в этом браузере (на iPhone открой сайт с иконки на экране «Домой»).'
    );
  }

  const list = (Array.isArray(orderNumbers) ? orderNumbers : [orderNumbers])
    .map((n) => String(n || '').trim().toUpperCase())
    .filter(Boolean);
  if (list.length === 0) {
    throw new Error('Нет активных заказов для подписки.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Ты запретил уведомления в настройках браузера.');
  }

  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;

  const keyResp = await fetch('/api/push/public-key/');
  if (!keyResp.ok) {
    throw new Error('Не удалось получить ключ уведомлений с сервера.');
  }
  const { public_key: publicKey } = await keyResp.json();

  const serverKeyBytes = urlBase64ToUint8Array(publicKey);
  let subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    const existingKey = subscription.options?.applicationServerKey
      ? new Uint8Array(subscription.options.applicationServerKey)
      : null;
    const keysMatch =
      existingKey &&
      existingKey.length === serverKeyBytes.length &&
      existingKey.every((byte, idx) => byte === serverKeyBytes[idx]);
    if (!keysMatch) {
      await subscription.unsubscribe().catch(() => {});
      subscription = null;
    }
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: serverKeyBytes,
    });
  }

  const subJson = subscription.toJSON();
  const res = await fetch('/api/push/subscribe/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      order_numbers: list,
      endpoint: subJson.endpoint,
      keys: subJson.keys,
    }),
  });
  if (!res.ok) {
    throw new Error('Сервер не смог сохранить подписку на уведомления.');
  }
  return true;
}
