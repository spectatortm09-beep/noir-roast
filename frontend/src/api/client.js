const API_BASE = '/api';

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json();
  }

  if (!response.ok) {
    let message = 'Произошла ошибка запроса';
    if (data && typeof data === 'object') {
      const firstKey = Object.keys(data)[0];
      const val = data[firstKey];
      if (Array.isArray(val) && val.length > 0) {
        message = String(val[0]);
      } else if (typeof val === 'string') {
        message = val;
      } else if (data.detail) {
        message = String(data.detail);
      }
    }
    const err = new Error(message);
    err.status = response.status;
    err.payload = data;
    throw err;
  }

  return data;
}

export const api = {
  getSettings: () => request('/settings/'),
  getMenu: () => request('/menu/'),
  createOrder: (payload) =>
    request('/orders/', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOrderByNumber: (orderNumber) =>
    request(`/orders/${encodeURIComponent(orderNumber)}/`),
  getStaffOrders: () => request('/staff/orders/'),
  updateOrderStatus: (orderId, status) =>
    request(`/staff/orders/${orderId}/status/`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  toggleProductStock: (productId, inStock) =>
    request(`/staff/products/${productId}/toggle-stock/`, {
      method: 'PATCH',
      body: typeof inStock === 'boolean' ? JSON.stringify({ in_stock: inStock }) : JSON.stringify({}),
    }),
};
