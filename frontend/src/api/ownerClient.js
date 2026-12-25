const TOKEN_KEY = 'noir_roast_owner_token';
const API_BASE = '/api/owner';

export function getOwnerToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setOwnerToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function extractErrorMessage(data, fallback = 'Ошибка запроса') {
  if (!data || typeof data !== 'object') return fallback;
  if (typeof data.detail === 'string') return data.detail;
  const firstKey = Object.keys(data)[0];
  if (!firstKey) return fallback;
  const val = data[firstKey];
  if (Array.isArray(val) && val.length > 0) return `${firstKey}: ${val[0]}`;
  if (typeof val === 'string') return val;
  return fallback;
}

async function ownerRequest(path, options = {}) {
  const token = getOwnerToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Token ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) return null;

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const err = new Error(extractErrorMessage(data, `Ошибка HTTP ${response.status}`));
    err.status = response.status;
    err.payload = data;
    throw err;
  }

  return data;
}

export const ownerApi = {
  // Auth
  getAuthConfig: () => ownerRequest('/auth/login/'),
  login: (username, password) =>
    ownerRequest('/auth/login/', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  loginDemo: () =>
    ownerRequest('/auth/login/', {
      method: 'POST',
      body: JSON.stringify({ demo_access: true }),
    }),
  logout: () => ownerRequest('/auth/logout/', { method: 'POST' }),
  me: () => ownerRequest('/auth/me/'),

  // Dashboard & Settings
  getStats: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.period) qs.set('period', params.period);
    if (params.dateFrom) qs.set('date_from', params.dateFrom);
    if (params.dateTo) qs.set('date_to', params.dateTo);
    if (params.ignoreReset) qs.set('ignore_reset', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return ownerRequest(`/stats/${suffix}`);
  },
  resetStats: (clear = false) =>
    ownerRequest('/stats/reset/', {
      method: 'POST',
      body: JSON.stringify({ clear }),
    }),
  getSettings: () => ownerRequest('/settings/'),
  updateSettings: (payload) =>
    ownerRequest('/settings/', { method: 'PATCH', body: JSON.stringify(payload) }),
  testTelegram: (telegram_bot_token, telegram_chat_id) =>
    ownerRequest('/telegram/test/', {
      method: 'POST',
      body: JSON.stringify({ telegram_bot_token, telegram_chat_id }),
    }),

  // Categories
  listCategories: () => ownerRequest('/categories/'),
  createCategory: (payload) =>
    ownerRequest('/categories/', { method: 'POST', body: JSON.stringify(payload) }),
  updateCategory: (id, payload) =>
    ownerRequest(`/categories/${id}/`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteCategory: (id) => ownerRequest(`/categories/${id}/`, { method: 'DELETE' }),

  // SubCategories
  listSubCategories: () => ownerRequest('/subcategories/'),
  createSubCategory: (payload) =>
    ownerRequest('/subcategories/', { method: 'POST', body: JSON.stringify(payload) }),
  updateSubCategory: (id, payload) =>
    ownerRequest(`/subcategories/${id}/`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteSubCategory: (id) => ownerRequest(`/subcategories/${id}/`, { method: 'DELETE' }),

  // Modifiers
  listModifiers: () => ownerRequest('/modifiers/'),
  createModifier: (payload) =>
    ownerRequest('/modifiers/', { method: 'POST', body: JSON.stringify(payload) }),
  updateModifier: (id, payload) =>
    ownerRequest(`/modifiers/${id}/`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteModifier: (id) => ownerRequest(`/modifiers/${id}/`, { method: 'DELETE' }),

  // Products
  listProducts: () => ownerRequest('/products/'),
  createProduct: (payload) =>
    ownerRequest('/products/', { method: 'POST', body: JSON.stringify(payload) }),
  updateProduct: (id, payload) =>
    ownerRequest(`/products/${id}/`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteProduct: (id) => ownerRequest(`/products/${id}/`, { method: 'DELETE' }),

  // Banners
  listBanners: () => ownerRequest('/banners/'),
  createBanner: (payload) =>
    ownerRequest('/banners/', { method: 'POST', body: JSON.stringify(payload) }),
  updateBanner: (id, payload) =>
    ownerRequest(`/banners/${id}/`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteBanner: (id) => ownerRequest(`/banners/${id}/`, { method: 'DELETE' }),

  uploadImage: (file, kind = 'product') => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('kind', kind);
    return ownerRequest('/upload-image/', {
      method: 'POST',
      body: formData,
    });
  },

  // Excel export / import
  exportExcel: async () => {
    const token = getOwnerToken();
    const res = await fetch(`${API_BASE}/menu/export-excel/`, {
      headers: token ? { Authorization: `Token ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error('Не удалось выгрузить Excel-файл.');
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'NOIR_ROAST_menu.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  importExcel: (file, mode = 'upsert') => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('mode', mode);
    return ownerRequest('/menu/import-excel/', {
      method: 'POST',
      body: formData,
    });
  },
};
