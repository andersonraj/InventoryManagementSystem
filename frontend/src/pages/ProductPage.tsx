import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { fetchProduct, fetchProductBatches, fetchTransactions, updateProductAlerts } from '../lib/api';
import type { Product, ProductBatch, Transaction } from '../lib/types';

export default function ProductPage() {
  const { id } = useParams();
  const [product, setProduct] = useState<Product | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [batches, setBatches] = useState<ProductBatch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [alertForm, setAlertForm] = useState({
    lowStockThreshold: '',
    expiryAlertDays: ''
  });
  const [alertSaving, setAlertSaving] = useState(false);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;

    const load = async () => {
      try {
        const [response, tx, batchResponse] = await Promise.all([
          fetchProduct(id),
          fetchTransactions({ productId: id, limit: 20 }),
          fetchProductBatches(id)
        ]);
        setProduct(response.product);
        setTransactions(tx.transactions);
        setBatches(batchResponse.batches);
        setAlertForm({
          lowStockThreshold: response.product.lowStockThreshold?.toString() ?? '',
          expiryAlertDays: response.product.expiryAlertDays?.toString() ?? ''
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load product');
      }
    };

    void load();
  }, [id]);

  if (error) {
    return <div className="page"><div className="alert error">{error}</div></div>;
  }

  if (!product) {
    return <div className="page">Loading product...</div>;
  }

  const handleSaveAlerts = async () => {
    if (!id) return;
    setAlertSaving(true);
    setAlertMessage(null);
    setAlertError(null);

    const parseValue = (value: string) => {
      if (!value.trim()) return { valid: true, value: null as number | null };
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
        return { valid: false, value: null };
      }
      return { valid: true, value: parsed };
    };

    const lowStockParsed = parseValue(alertForm.lowStockThreshold);
    const expiryParsed = parseValue(alertForm.expiryAlertDays);

    if (!lowStockParsed.valid || !expiryParsed.valid) {
      setAlertError('Alert values must be whole numbers (0 or higher).');
      setAlertSaving(false);
      return;
    }

    try {
      await updateProductAlerts(id, {
        lowStockThreshold: lowStockParsed.value,
        expiryAlertDays: expiryParsed.value
      });
      const refreshed = await fetchProduct(id);
      setProduct(refreshed.product);
      setAlertMessage('Alert settings saved.');
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : 'Failed to save alert settings');
    } finally {
      setAlertSaving(false);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>{product.name}</h2>
          <p>
            SKU: {product.sku || '-'} | Category: {product.category?.name || 'Unassigned'} | Batches:{' '}
            {product.batchSummary?.batchCount ?? 0} | Earliest expiry:{' '}
            {product.batchSummary?.batchCount
              ? product.batchSummary.earliestExpiry
                ? new Date(product.batchSummary.earliestExpiry).toLocaleDateString()
                : 'No expiry'
              : '-'}
          </p>
        </div>
        <div className="stock-pill">Stock: {product.stock ?? 0}</div>
      </div>
      {product.alerts?.lowStock && (
        <div className="alert error">
          Low stock alert: {product.stock ?? 0} (threshold {product.alerts.lowStockThreshold ?? 0})
        </div>
      )}
      {product.alerts?.expirySoon && (
        <div className="alert error">
          Expiry alert: batch expires by{' '}
          {product.alerts.nearestExpiry
            ? new Date(product.alerts.nearestExpiry).toLocaleDateString()
            : 'soon'} (within {product.alerts.expiryAlertDays ?? 0} days)
        </div>
      )}

      <section className="card">
        <h3>Barcodes</h3>
        <div className="tag-row">
          {product.barcodes?.map((barcode) => (
            <span key={barcode.id} className="tag">{barcode.code}</span>
          ))}
          {!product.barcodes?.length && <span className="tag">No barcodes assigned</span>}
        </div>
      </section>

      <section className="card">
        <h3>Alert settings</h3>
        <div className="form-grid">
          <label className="field">
            <span>Low stock threshold (qty)</span>
            <input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={alertForm.lowStockThreshold}
              onChange={(event) => setAlertForm({ ...alertForm, lowStockThreshold: event.target.value })}
            />
          </label>
          <label className="field">
            <span>Expiry alert days</span>
            <input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={alertForm.expiryAlertDays}
              onChange={(event) => setAlertForm({ ...alertForm, expiryAlertDays: event.target.value })}
            />
          </label>
        </div>
        <div className="row wrap">
          <button className="button primary" type="button" onClick={() => void handleSaveAlerts()} disabled={alertSaving}>
            Save alerts
          </button>
        </div>
        {alertMessage && <div className="alert success">{alertMessage}</div>}
        {alertError && <div className="alert error">{alertError}</div>}
      </section>

      <section className="card">
        <h3>Batches</h3>
        {batches.length ? (
          <div className="table">
            <div className="table-row header three-col">
              <div>Expiry</div>
              <div>Stock</div>
              <div>Added</div>
            </div>
            {batches.map((batch) => (
              <div key={batch.id} className="table-row three-col">
                <div>{batch.expiryDate ? new Date(batch.expiryDate).toLocaleDateString() : 'No expiry'}</div>
                <div>{batch.stock ?? 0}</div>
                <div>{new Date(batch.createdAt).toLocaleDateString()}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-title">No batches</div>
            <div className="empty-subtitle">Inbound stock will create batches.</div>
          </div>
        )}
      </section>

      <section className="card">
        <h3>Recent transactions</h3>
        <div className="table">
          <div className="table-row header four-col">
            <div>Time</div>
            <div>Kind</div>
            <div>Qty</div>
            <div>User</div>
          </div>
          {transactions.map((tx) => (
            <div key={tx.id} className="table-row four-col">
              <div>{new Date(tx.createdAt).toLocaleString()}</div>
              <div>{tx.kind}</div>
              <div>{tx.qty}</div>
              <div>{tx.user?.username || '-'}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
