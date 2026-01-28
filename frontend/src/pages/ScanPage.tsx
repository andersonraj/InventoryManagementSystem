import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addBarcode,
  createProduct,
  createTransaction,
  fetchCategories,
  fetchProductBatches,
  fetchProductByBarcode
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { useRealtime } from '../lib/realtime';
import type { Category, Product, ProductBatch, Transaction } from '../lib/types';

type Mode = 'IN' | 'OUT';

type PendingAction = {
  product: Product;
  kind: Mode;
};

export default function ScanPage() {
  const { user } = useAuth();
  const { lastEvent } = useRealtime();
  const inputRef = useRef<HTMLInputElement>(null);
  const qtyRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<Mode>('IN');
  const [scanValue, setScanValue] = useState('');
  const [product, setProduct] = useState<Product | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [pendingQtyInput, setPendingQtyInput] = useState('1');
  const [pendingExpiryInput, setPendingExpiryInput] = useState('');
  const [pendingBatches, setPendingBatches] = useState<ProductBatch[]>([]);
  const [pendingBatchId, setPendingBatchId] = useState('');
  const [pendingBatchLoading, setPendingBatchLoading] = useState(false);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastTransaction, setLastTransaction] = useState<Transaction | null>(null);
  const [newProduct, setNewProduct] = useState({
    name: '',
    categoryId: ''
  });
  const [initialQtyInput, setInitialQtyInput] = useState('1');
  const [createExpiryInput, setCreateExpiryInput] = useState('');

  const loadCategories = async () => {
    try {
      const response = await fetchCategories();
      setCategories(response.categories);
    } catch (_error) {
      // Ignore category load failures on scan view.
    }
  };

  useEffect(() => {
    void loadCategories();
  }, []);

  useEffect(() => {
    if (!lastEvent) return;
    if (lastEvent.event.startsWith('category.')) {
      void loadCategories();
    }
  }, [lastEvent]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [scanValue, notFoundCode]);

  useEffect(() => {
    if (pendingAction) {
      qtyRef.current?.focus();
    }
  }, [pendingAction]);

  useEffect(() => {
    if (!pendingAction) {
      setPendingBatches([]);
      setPendingBatchId('');
      setPendingExpiryInput('');
      setPendingBatchLoading(false);
      return;
    }

    setPendingBatchId('');
    setPendingExpiryInput('');

    if (pendingAction.kind !== 'OUT') {
      setPendingBatches([]);
      setPendingBatchLoading(false);
      return;
    }

    setPendingBatchLoading(true);
    fetchProductBatches(pendingAction.product.id)
      .then((response) => {
        setPendingBatches(response.batches);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load batches');
      })
      .finally(() => {
        setPendingBatchLoading(false);
      });
  }, [pendingAction]);

  useEffect(() => {
    setPendingAction(null);
    setPendingBatches([]);
    setPendingBatchId('');
    setPendingExpiryInput('');
  }, [mode]);

  const parsePositiveInt = (value: string) => {
    if (!value.trim()) return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return null;
    const intValue = Math.floor(parsed);
    if (intValue < 1) return null;
    return intValue;
  };

  const handleScannedCode = async (code: string) => {
    if (pendingAction) {
      setError('Confirm the current quantity first.');
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const response = await fetchProductByBarcode(code);
      const found = response.product;
      setProduct(found);
      setNotFoundCode(null);
      setPendingAction({ product: found, kind: mode });
      setPendingQtyInput('1');
    } catch (err) {
      const messageText = err instanceof Error ? err.message : 'Scan failed';
      if (messageText.toLowerCase().includes('not found')) {
        setProduct(null);
        setPendingAction(null);
        setNotFoundCode(code);
      } else {
        setError(messageText);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleScan = async () => {
    const code = scanValue.trim();
    if (!code) return;
    setScanValue('');
    await handleScannedCode(code);
  };

  const handleConfirmPending = async () => {
    if (!pendingAction) return;

    const qtyValue = parsePositiveInt(pendingQtyInput);
    if (!qtyValue) {
      setError('Quantity is required.');
      return;
    }

    if (pendingAction.kind === 'OUT' && !pendingBatchId) {
      setError('Select a batch before confirming outbound.');
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const transactionResponse = await createTransaction({
        productId: pendingAction.product.id,
        qty: qtyValue,
        kind: pendingAction.kind,
        batchId: pendingAction.kind === 'OUT' ? pendingBatchId : undefined,
        expiryDate: pendingAction.kind === 'IN' && pendingExpiryInput.trim()
          ? pendingExpiryInput.trim()
          : undefined
      });

      setLastTransaction(transactionResponse.transaction);
      const delta = pendingAction.kind === 'IN' ? qtyValue : -qtyValue;
      setProduct((prev) =>
        prev ? { ...prev, stock: (prev.stock ?? 0) + delta } : prev
      );
      setMessage(`Recorded ${pendingAction.kind} of ${qtyValue}.`);
      setPendingAction(null);
      setPendingQtyInput('1');
      setPendingExpiryInput('');
      setPendingBatchId('');
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transaction failed');
    } finally {
      setLoading(false);
    }
  };

  const handleUndo = async () => {
    if (!lastTransaction) return;

    let undoKind: Mode | 'ADJUST' = 'IN';
    let undoQty = Math.abs(lastTransaction.qty);
    const undoBatchId = lastTransaction.batchId || lastTransaction.batch?.id;

    if (lastTransaction.kind === 'IN') {
      undoKind = 'OUT';
    } else if (lastTransaction.kind === 'OUT') {
      undoKind = 'IN';
    } else {
      undoKind = 'ADJUST';
      undoQty = -lastTransaction.qty;
    }

    if (!undoBatchId) {
      setError('Cannot undo: batch selection is missing for this transaction.');
      return;
    }

    try {
      await createTransaction({
        productId: lastTransaction.productId,
        qty: undoQty,
        kind: undoKind,
        batchId: undoBatchId
      });
      setMessage('Undo recorded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Undo failed');
    }
  };

  const handleCreateProduct = async () => {
    if (!notFoundCode) return;
    setLoading(true);
    setError(null);

    const qtyValue = parsePositiveInt(initialQtyInput);
    if (!qtyValue) {
      setError('Initial quantity is required.');
      setLoading(false);
      return;
    }

    try {
      const response = await createProduct({
        name: newProduct.name.trim(),
        categoryId: newProduct.categoryId || undefined
      });

      await addBarcode({ code: notFoundCode, productId: response.product.id });
      await createTransaction({
        productId: response.product.id,
        qty: qtyValue,
        kind: 'IN',
        note: 'Initial stock',
        expiryDate: createExpiryInput.trim() || undefined
      });

      setProduct({ ...response.product, stock: qtyValue });
      setNotFoundCode(null);
      setNewProduct({ name: '', categoryId: '' });
      setInitialQtyInput('1');
      setCreateExpiryInput('');
      setMessage('Product created and barcode assigned.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    } finally {
      setLoading(false);
    }
  };

  const modeLabel = useMemo(() => (mode === 'IN' ? 'Inbound' : 'Outbound'), [mode]);
  const pendingQtyValue = parsePositiveInt(pendingQtyInput);
  const pendingLabel = pendingAction?.kind === 'IN' ? 'Inbound qty' : 'Outbound qty';
  const pendingButton = pendingAction?.kind === 'IN' ? 'Confirm inbound' : 'Confirm outbound';
  const requiresBatch = pendingAction?.kind === 'OUT';
  const canConfirm = Boolean(pendingQtyValue) && (!requiresBatch || Boolean(pendingBatchId));

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Scan Station</h2>
          <p>Scan barcodes with a hardware scanner or use the input field.</p>
        </div>
        <div className="mode-switch">
          <button
            className={`button ${mode === 'IN' ? 'primary' : 'ghost'}`}
            type="button"
            onClick={() => setMode('IN')}
          >
            Inbound
          </button>
          <button
            className={`button ${mode === 'OUT' ? 'primary' : 'ghost'}`}
            type="button"
            onClick={() => setMode('OUT')}
          >
            Outbound
          </button>
        </div>
      </div>

      <div className="scan-grid">
        <section className="card">
          <div className="scan-input-row">
            <div className="field">
              <span>Scan input</span>
              <input
                ref={inputRef}
                type="text"
                value={scanValue}
                onChange={(event) => setScanValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void handleScan();
                  }
                }}
                placeholder="Ready for barcode scan"
              />
            </div>
          </div>
          <div className="scan-actions">
            <button
              className="button primary"
              type="button"
              onClick={() => void handleScan()}
              disabled={loading}
            >
              Record {modeLabel}
            </button>
            <button
              className="button ghost"
              type="button"
              onClick={handleUndo}
              disabled={!lastTransaction}
            >
              Undo last
            </button>
          </div>
          {message && <div className="alert success">{message}</div>}
          {error && <div className="alert error">{error}</div>}
        </section>

        <section className="card">
          <h3>Result</h3>
          {product ? (
            <div className="product-card">
              <div>
                <div className="product-name">{product.name}</div>
                <div className="product-meta">Category: {product.category?.name || 'Unassigned'}</div>
              </div>
              <div className="stock-pill">Stock: {product.stock ?? 0}</div>
            </div>
          ) : (
            <div className="empty-state">
              <div className="empty-title">No product loaded</div>
              <div className="empty-subtitle">Scan a barcode to start.</div>
            </div>
          )}
          {product?.alerts?.lowStock && (
            <div className="alert error">
              Low stock alert: {product.stock ?? 0} (threshold {product.alerts.lowStockThreshold ?? 0})
            </div>
          )}
          {product?.alerts?.expirySoon && (
            <div className="alert error">
              Expiry alert: batch expires by{' '}
              {product.alerts.nearestExpiry
                ? new Date(product.alerts.nearestExpiry).toLocaleDateString()
                : 'soon'} (within {product.alerts.expiryAlertDays ?? 0} days)
            </div>
          )}
          {pendingAction && (
            <div className="transaction-panel">
              <label className="field">
                <span>{pendingLabel}</span>
                <input
                  ref={qtyRef}
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  required
                  value={pendingQtyInput}
                  onChange={(event) => setPendingQtyInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void handleConfirmPending();
                    }
                  }}
                />
              </label>
              {pendingAction.kind === 'IN' && (
                <label className="field">
                  <span>Expiry date (optional)</span>
                  <input
                    type="date"
                    value={pendingExpiryInput}
                    onChange={(event) => setPendingExpiryInput(event.target.value)}
                  />
                </label>
              )}
              {pendingAction.kind === 'OUT' && (
                <div className="field">
                  <span>Select batch</span>
                  {pendingBatchLoading ? (
                    <div className="hint">Loading batches...</div>
                  ) : pendingBatches.length ? (
                    <div className="batch-list">
                      {pendingBatches.map((batch) => (
                        <label
                          key={batch.id}
                          className={`batch-option ${pendingBatchId === batch.id ? 'active' : ''}`}
                        >
                          <input
                            type="radio"
                            name="batch"
                            value={batch.id}
                            checked={pendingBatchId === batch.id}
                            onChange={() => setPendingBatchId(batch.id)}
                          />
                          <div>
                            <div className="product-name">
                              {batch.expiryDate
                                ? new Date(batch.expiryDate).toLocaleDateString()
                                : 'No expiry'}
                            </div>
                            <div className="product-meta">Stock: {batch.stock ?? 0}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <div className="hint">No batches available for outbound.</div>
                  )}
                </div>
              )}
              <div className="row">
                <button
                  className="button primary"
                  type="button"
                  onClick={() => void handleConfirmPending()}
                  disabled={loading || !canConfirm}
                >
                  {pendingButton}
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => setPendingAction(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {notFoundCode && (
        <section className="card">
          <h3>Barcode not found</h3>
          <p>Code: <strong>{notFoundCode}</strong></p>
          <div className="scan-grid">
            <div>
              <h4>Create product</h4>
              <div className="form-grid">
                <label className="field">
                  <span>Name</span>
                  <input
                    type="text"
                    value={newProduct.name}
                    onChange={(event) => setNewProduct({ ...newProduct, name: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Category</span>
                  <select
                    value={newProduct.categoryId}
                    onChange={(event) => setNewProduct({ ...newProduct, categoryId: event.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Initial qty</span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    required
                    value={initialQtyInput}
                    onChange={(event) => setInitialQtyInput(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Expiry date (optional)</span>
                  <input
                    type="date"
                    value={createExpiryInput}
                    onChange={(event) => setCreateExpiryInput(event.target.value)}
                  />
                </label>
              </div>
              <button
                className="button primary"
                type="button"
                onClick={() => void handleCreateProduct()}
                disabled={loading || !newProduct.name.trim() || !parsePositiveInt(initialQtyInput)}
              >
                Create product
              </button>
              {user?.role !== 'ADMIN' && (
                <p className="hint">Admin can edit details later.</p>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
