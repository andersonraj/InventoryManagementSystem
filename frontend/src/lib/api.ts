import type {
  Category,
  Incident,
  IncidentStatus,
  IncidentType,
  Product,
  ProductBatch,
  Role,
  Transaction,
  TransactionKind,
  User
} from './types';

function resolveApiBaseUrl() {
  const raw = typeof import.meta.env.VITE_API_BASE_URL === 'string'
    ? import.meta.env.VITE_API_BASE_URL.trim()
    : '';
  if (raw && raw.toLowerCase() !== 'auto') {
    return raw;
  }

  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol;
    const host = window.location.hostname;
    const normalizedHost = host.includes(':') ? `[${host}]` : host;
    return `${protocol}//${normalizedHost}:4000`;
  }

  return 'http://localhost:4000';
}

export const API_BASE_URL = resolveApiBaseUrl();

const AUTH_STORAGE =
  typeof import.meta.env.VITE_AUTH_STORAGE === 'string'
    ? import.meta.env.VITE_AUTH_STORAGE.toLowerCase()
    : 'session';

function getAuthStorage() {
  if (typeof window === 'undefined') return null;
  if (AUTH_STORAGE === 'local') return window.localStorage;
  if (AUTH_STORAGE === 'session') return window.sessionStorage;
  return null;
}

export function getStoredToken() {
  return getAuthStorage()?.getItem('token') ?? null;
}

let authToken: string | null = getStoredToken();

export function setAuthToken(token: string | null) {
  authToken = token;
  const storage = getAuthStorage();
  if (!storage) return;
  if (token) {
    storage.setItem('token', token);
  } else {
    storage.removeItem('token');
  }
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});

  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers
  });

  if (!response.ok) {
    let message = 'Request failed';
    try {
      const data = (await response.json()) as { message?: string };
      message = data.message ?? message;
    } catch (_error) {
      message = response.statusText || message;
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export async function login(username: string, password: string) {
  return apiFetch<{ token: string; user: User }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });
}

export async function fetchMe() {
  return apiFetch<{ user: User }>('/me');
}

export async function fetchCategories(includeInactive = false) {
  const query = includeInactive ? '?includeInactive=true' : '';
  return apiFetch<{ categories: Category[] }>(`/categories${query}`);
}

export async function createCategory(name: string) {
  return apiFetch<{ category: Category }>('/categories', {
    method: 'POST',
    body: JSON.stringify({ name })
  });
}

export async function updateCategory(id: string, data: { name?: string; isActive?: boolean }) {
  return apiFetch<{ category: Category }>(`/categories/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data)
  });
}

export async function deactivateCategory(id: string) {
  return apiFetch<{ category: Category }>(`/categories/${id}/deactivate`, {
    method: 'PATCH'
  });
}

export async function fetchProducts(search?: string, includeStock = false) {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (includeStock) params.set('includeStock', 'true');
  const query = params.toString();
  return apiFetch<{ products: Product[] }>(`/products${query ? `?${query}` : ''}`);
}

export async function fetchProduct(id: string) {
  return apiFetch<{ product: Product }>(`/products/${id}`);
}

export async function createProduct(payload: {
  name: string;
  sku?: string;
  categoryId?: string | null;
  cost?: number | null;
  price?: number | null;
}) {
  return apiFetch<{ product: Product }>('/products', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateProduct(id: string, payload: {
  name?: string;
  sku?: string;
  categoryId?: string | null;
  cost?: number | null;
  price?: number | null;
}) {
  return apiFetch<{ product: Product }>(`/products/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function updateProductAlerts(id: string, payload: {
  lowStockThreshold?: number | null;
  expiryAlertDays?: number | null;
}) {
  return apiFetch<{ product: Product }>(`/products/${id}/alerts`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function deleteProduct(id: string) {
  return apiFetch<{ ok: boolean }>(`/products/${id}`, {
    method: 'DELETE'
  });
}

export async function addBarcode(payload: { code: string; productId: string }) {
  return apiFetch<{ barcode: { id: string; code: string; productId: string } }>('/barcodes', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function fetchProductByBarcode(code: string) {
  return apiFetch<{ product: Product }>(`/products/by-barcode/${encodeURIComponent(code)}`);
}

export async function createTransaction(payload: {
  productId: string;
  batchId?: string | null;
  expiryDate?: string | null;
  qty: number;
  kind: TransactionKind;
  note?: string;
}) {
  return apiFetch<{ transaction: Transaction }>('/transactions', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function fetchProductBatches(productId: string) {
  return apiFetch<{ batches: ProductBatch[] }>(`/products/${productId}/batches`);
}

export async function updateProductBatch(batchId: string, payload: { expiryDate: string | null }) {
  return apiFetch<{ batch: ProductBatch }>(`/products/batches/${batchId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function fetchTransactions(filters: {
  userId?: string;
  productId?: string;
  kind?: TransactionKind;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
} = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value));
    }
  });

  const query = params.toString();
  return apiFetch<{ transactions: Transaction[] }>(`/transactions${query ? `?${query}` : ''}`);
}

export async function createIncident(payload: { type?: IncidentType; note: string }) {
  return apiFetch<{ incident: Incident }>('/incidents', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function uploadIncidentPhoto(incidentId: string, file: File) {
  const formData = new FormData();
  formData.append('file', file);
  return apiFetch<{ photo: { filePath: string } }>(`/incidents/${incidentId}/photos`, {
    method: 'POST',
    body: formData
  });
}

export async function fetchIncidents(filters: {
  status?: IncidentStatus;
  createdById?: string;
  from?: string;
  to?: string;
} = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value));
    }
  });
  const query = params.toString();
  return apiFetch<{ incidents: Incident[] }>(`/incidents${query ? `?${query}` : ''}`);
}

export async function fetchIncidentSummary(limit?: number) {
  const params = new URLSearchParams();
  if (limit) {
    params.set('limit', String(limit));
  }
  const query = params.toString();
  return apiFetch<{ incidents: Incident[] }>(`/incidents/summary${query ? `?${query}` : ''}`);
}

export async function updateIncidentStatus(id: string, status: IncidentStatus) {
  return apiFetch<{ incident: Incident }>(`/incidents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status })
  });
}

export async function deleteIncident(id: string) {
  return apiFetch<{ ok: boolean }>(`/incidents/${id}`, {
    method: 'DELETE'
  });
}

export async function fetchUsers() {
  return apiFetch<{ users: User[] }>('/admin/users');
}

export async function createUser(payload: { username: string; password: string; role: Role }) {
  return apiFetch<{ user: User }>('/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateUser(id: string, payload: { password?: string; isActive?: boolean; role?: Role }) {
  return apiFetch<{ user: User }>(`/admin/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload)
  });
}

export async function deleteUser(id: string) {
  return apiFetch<{ ok: boolean }>(`/admin/users/${id}`, {
    method: 'DELETE'
  });
}
