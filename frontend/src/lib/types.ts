export type Role = 'ADMIN' | 'STAFF';
export type TransactionKind = 'IN' | 'OUT' | 'ADJUST';
export type IncidentStatus = 'OPEN' | 'IN_REVIEW' | 'CLOSED';
export type IncidentType = 'DAMAGE' | 'MISSING' | 'OTHER';

export type User = {
  id: string;
  username: string;
  role: Role;
  isActive?: boolean;
  createdAt?: string;
  lastLoginAt?: string | null;
};

export type Category = {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  createdById?: string;
};

export type Barcode = {
  id: string;
  code: string;
  productId: string;
};

export type BatchSummary = {
  batchCount: number;
  earliestExpiry: string | null;
};

export type ProductBatch = {
  id: string;
  productId: string;
  expiryDate?: string | null;
  createdAt: string;
  stock?: number;
};

export type ProductAlerts = {
  lowStock: boolean;
  lowStockThreshold: number | null;
  expirySoon: boolean;
  expiryAlertDays: number | null;
  nearestExpiry: string | null;
};

export type Product = {
  id: string;
  name: string;
  sku?: string | null;
  categoryId?: string | null;
  cost?: number | null;
  price?: number | null;
  lowStockThreshold?: number | null;
  expiryAlertDays?: number | null;
  createdAt: string;
  updatedAt: string;
  category?: Category | null;
  barcodes?: Barcode[];
  stock?: number;
  batchSummary?: BatchSummary;
  alerts?: ProductAlerts;
};

export type Transaction = {
  id: string;
  productId: string;
  batchId?: string | null;
  qty: number;
  kind: TransactionKind;
  note?: string | null;
  userId: string;
  createdAt: string;
  product?: Product;
  batch?: ProductBatch | null;
  user?: User;
};

export type IncidentPhoto = {
  id: string;
  incidentId: string;
  filePath: string;
  mimeType: string;
  createdAt: string;
};

export type Incident = {
  id: string;
  type?: IncidentType | null;
  note: string;
  status: IncidentStatus;
  createdById: string;
  createdAt: string;
  photos?: IncidentPhoto[];
  createdBy?: User;
};
