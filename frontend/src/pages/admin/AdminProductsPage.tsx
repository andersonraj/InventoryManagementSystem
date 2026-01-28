import { useEffect, useState } from 'react';
import {
  createTransaction,
  deleteProduct,
  fetchCategories,
  fetchProductBatches,
  fetchProducts,
  updateProduct,
  updateProductAlerts,
  updateProductBatch
} from '../../lib/api';
import type { Category, Product, ProductBatch } from '../../lib/types';

export default function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);
  const [form, setForm] = useState({
    name: '',
    categoryId: ''
  });
  const [alertForm, setAlertForm] = useState({
    lowStockThreshold: '',
    expiryAlertDays: ''
  });
  const [alertSaving, setAlertSaving] = useState(false);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const [alertError, setAlertError] = useState<string | null>(null);
  const [batches, setBatches] = useState<ProductBatch[]>([]);
  const [selectedBatch, setSelectedBatch] = useState<ProductBatch | null>(null);
  const [batchExpiryInput, setBatchExpiryInput] = useState('');
  const [setQtyInput, setSetQtyInput] = useState('');
  const [qtyNote, setQtyNote] = useState('');
  const [batchActionLoading, setBatchActionLoading] = useState(false);
  const [batchActionError, setBatchActionError] = useState<string | null>(null);
  const [batchActionMessage, setBatchActionMessage] = useState<string | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async (query = '') => {
    const [prod, cat] = await Promise.all([fetchProducts(query, true), fetchCategories(true)]);
    setProducts(prod.products);
    setCategories(cat.categories);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSearch = async () => {
    void load(search);
  };

  const resetBatchEditor = () => {
    setSelectedBatch(null);
    setBatchExpiryInput('');
    setSetQtyInput('');
    setQtyNote('');
    setBatchActionError(null);
    setBatchActionMessage(null);
  };

  const resetAlertEditor = () => {
    setAlertForm({
      lowStockThreshold: '',
      expiryAlertDays: ''
    });
    setAlertMessage(null);
    setAlertError(null);
  };

  const loadBatches = async (productId: string) => {
    setBatchLoading(true);
    setBatchError(null);
    try {
      const response = await fetchProductBatches(productId);
      setBatches(response.batches);
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : 'Failed to load batches');
      setBatches([]);
    } finally {
      setBatchLoading(false);
    }
  };

  const handleSelect = (product: Product) => {
    setSelected(product);
    setForm({
      name: product.name,
      categoryId: product.categoryId || ''
    });
    setAlertForm({
      lowStockThreshold: product.lowStockThreshold?.toString() ?? '',
      expiryAlertDays: product.expiryAlertDays?.toString() ?? ''
    });
    setAlertMessage(null);
    setAlertError(null);
    resetBatchEditor();
    void loadBatches(product.id);
  };

  useEffect(() => {
    if (!selectedBatch) return;
    const updated = batches.find((batch) => batch.id === selectedBatch.id);
    if (updated) {
      setSelectedBatch(updated);
    } else {
      setSelectedBatch(null);
    }
  }, [batches, selectedBatch]);

  useEffect(() => {
    if (!selectedBatch) {
      setBatchExpiryInput('');
      setSetQtyInput('');
      setQtyNote('');
    }
  }, [selectedBatch]);

  const handleSelectBatch = (batch: ProductBatch) => {
    setSelectedBatch(batch);
    setBatchExpiryInput(batch.expiryDate ? batch.expiryDate.slice(0, 10) : '');
    setSetQtyInput('');
    setQtyNote('');
    setBatchActionError(null);
    setBatchActionMessage(null);
  };

  const parseDesiredQty = (value: string) => {
    if (!value.trim()) return undefined;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return null;
    const intValue = Math.floor(parsed);
    if (intValue < 0) return null;
    return intValue;
  };

  const handleSave = async () => {
    if (!selected) return;
    setError(null);
    try {
      await updateProduct(selected.id, {
        name: form.name.trim() || undefined,
        categoryId: form.categoryId || null
      });
      await load(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleSaveAlerts = async () => {
    if (!selected) return;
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
      await updateProductAlerts(selected.id, {
        lowStockThreshold: lowStockParsed.value,
        expiryAlertDays: expiryParsed.value
      });
      setAlertMessage('Alert settings saved.');
      await load(search);
    } catch (err) {
      setAlertError(err instanceof Error ? err.message : 'Failed to save alert settings');
    } finally {
      setAlertSaving(false);
    }
  };

  const handleSaveBatch = async () => {
    if (!selected || !selectedBatch) return;
    const desiredQty = parseDesiredQty(setQtyInput);
    if (desiredQty === null) {
      setBatchActionError('Enter a valid quantity (0 or higher).');
      return;
    }

    const expiryInput = batchExpiryInput.trim();
    const currentExpiry = selectedBatch.expiryDate ? selectedBatch.expiryDate.slice(0, 10) : '';
    const expiryChanged = expiryInput !== currentExpiry;

    const hasQtyChange = desiredQty !== undefined;
    const currentQty = selectedBatch.stock ?? 0;
    const delta = hasQtyChange ? desiredQty - currentQty : 0;

    if (!expiryChanged && !hasQtyChange) {
      setBatchActionError('No changes to save.');
      return;
    }

    if (hasQtyChange && delta === 0) {
      setBatchActionError('Quantity is unchanged.');
      return;
    }

    if (hasQtyChange && !qtyNote.trim()) {
      setBatchActionError('Note is required.');
      return;
    }

    setBatchActionLoading(true);
    setBatchActionError(null);
    setBatchActionMessage(null);

    try {
      if (expiryChanged) {
        await updateProductBatch(selectedBatch.id, {
          expiryDate: expiryInput || null
        });
      }

      if (hasQtyChange) {
        await createTransaction({
          productId: selected.id,
          batchId: selectedBatch.id,
          qty: delta,
          kind: 'ADJUST',
          note: qtyNote.trim()
        });
      }

      setSetQtyInput('');
      setQtyNote('');
      if (expiryChanged && hasQtyChange) {
        setBatchActionMessage('Expiry and quantity updated.');
      } else if (expiryChanged) {
        setBatchActionMessage('Expiry updated.');
      } else {
        setBatchActionMessage('Quantity updated.');
      }

      if (hasQtyChange) {
        await Promise.all([loadBatches(selected.id), load(search)]);
      } else {
        await loadBatches(selected.id);
      }
    } catch (err) {
      setBatchActionError(err instanceof Error ? err.message : 'Failed to save batch changes');
    } finally {
      setBatchActionLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    const confirmed = window.confirm(
      'Delete this product and all related barcodes/transactions? This cannot be undone.'
    );
    if (!confirmed) return;

    setError(null);
    try {
      await deleteProduct(selected.id);
      setSelected(null);
      setForm({
        name: '',
        categoryId: ''
      });
      setBatches([]);
      setBatchError(null);
      resetBatchEditor();
      await load(search);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleCloseEditor = () => {
    setSelected(null);
    setForm({
      name: '',
      categoryId: ''
    });
    setBatches([]);
    setBatchError(null);
    resetBatchEditor();
    resetAlertEditor();
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Products</h2>
          <p>Admin editing for product details.</p>
        </div>
        <div className="search-bar">
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search products"
          />
          <button className="button primary" type="button" onClick={handleSearch}>
            Search
          </button>
        </div>
      </div>

      <section className="card">
        <h3>Product list</h3>
        <div className="table">
          <div className="table-row header seven-col">
            <div>Sl No</div>
            <div>Barcode</div>
            <div>Category</div>
            <div>Name</div>
            <div>Qty</div>
            <div>Batches</div>
            <div>Expiry(s)</div>
          </div>
          {products.map((product, index) => {
            const barcode = product.barcodes?.[0]?.code || '-';
            const summary = product.batchSummary;
            let expiry = '-';
            if (summary && summary.batchCount > 0) {
              if (summary.earliestExpiry) {
                const extra = summary.batchCount > 1 ? ` (+${summary.batchCount - 1})` : '';
                expiry = `${new Date(summary.earliestExpiry).toLocaleDateString()}${extra}`;
              } else {
                expiry = summary.batchCount > 1
                  ? `No expiry (+${summary.batchCount - 1})`
                  : 'No expiry';
              }
            }

            return (
              <button
                key={product.id}
                type="button"
                className={`table-row seven-col clickable button-row ${selected?.id === product.id ? 'active' : ''}`}
                onClick={() => handleSelect(product)}
              >
                <div>{index + 1}</div>
                <div>{barcode}</div>
                <div>{product.category?.name || 'Unassigned'}</div>
                <div>{product.name}</div>
                <div>{product.stock ?? 0}</div>
                <div>{summary?.batchCount ?? 0}</div>
                <div>{expiry}</div>
              </button>
            );
          })}
        </div>
      </section>

      {selected && (
        <div className="modal-backdrop" onClick={handleCloseEditor}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="row wrap modal-header">
              <div>
                <h3>Edit product</h3>
                <div className="product-meta">{selected.name}</div>
              </div>
              <button className="button ghost" type="button" onClick={handleCloseEditor}>
                Close
              </button>
            </div>
            <div className="grid-list">
              <div className="form-grid">
                <label className="field">
                  <span>Name</span>
                  <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
                </label>
                <label className="field">
                  <span>Category</span>
                  <select
                    value={form.categoryId}
                    onChange={(event) => setForm({ ...form, categoryId: event.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="row wrap">
                <button className="button primary" type="button" onClick={() => void handleSave()}>
                  Save changes
                </button>
                <button className="button ghost" type="button" onClick={() => void handleDelete()}>
                  Delete product
                </button>
              </div>
              {error && <div className="alert error">{error}</div>}
              <div>
                <h4>Alert settings</h4>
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
                  <button
                    className="button primary"
                    type="button"
                    onClick={() => void handleSaveAlerts()}
                    disabled={alertSaving}
                  >
                    Save alerts
                  </button>
                </div>
                {alertMessage && <div className="alert success">{alertMessage}</div>}
                {alertError && <div className="alert error">{alertError}</div>}
              </div>
              <div>
                <h4>Batches</h4>
                {batchLoading ? (
                  <div className="hint">Loading batches...</div>
                ) : batchError ? (
                  <div className="alert error">{batchError}</div>
                ) : batches.length ? (
                  <div className="table">
                    <div className="table-row header three-col">
                      <div>Expiry</div>
                      <div>Qty</div>
                      <div>Added</div>
                    </div>
                    {batches.map((batch) => (
                      <button
                        key={batch.id}
                        type="button"
                        className={`table-row three-col clickable button-row ${selectedBatch?.id === batch.id ? 'active' : ''}`}
                        onClick={() => handleSelectBatch(batch)}
                      >
                        <div>{batch.expiryDate ? new Date(batch.expiryDate).toLocaleDateString() : 'No expiry'}</div>
                        <div>{batch.stock ?? 0}</div>
                        <div>{new Date(batch.createdAt).toLocaleDateString()}</div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <div className="empty-title">No batches</div>
                    <div className="empty-subtitle">Inbound stock creates batches.</div>
                  </div>
                )}
                {batches.length > 0 && (
                  <div className="grid-list">
                    {selectedBatch ? (
                      <>
                        <div className="product-meta">
                          Selected batch: {selectedBatch.expiryDate ? new Date(selectedBatch.expiryDate).toLocaleDateString() : 'No expiry'} | Stock: {selectedBatch.stock ?? 0}
                        </div>
                        <div className="form-grid">
                          <label className="field">
                            <span>Expiry date</span>
                            <input
                              type="date"
                              value={batchExpiryInput}
                              onChange={(event) => setBatchExpiryInput(event.target.value)}
                            />
                          </label>
                          <label className="field">
                            <span>Set qty</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              step={1}
                              value={setQtyInput}
                              onChange={(event) => setSetQtyInput(event.target.value)}
                            />
                          </label>
                          <label className="field full">
                            <span>Note (required for qty)</span>
                            <input
                              type="text"
                              value={qtyNote}
                              onChange={(event) => setQtyNote(event.target.value)}
                            />
                          </label>
                        </div>
                        <div className="row wrap">
                          <button
                            className="button primary"
                            type="button"
                            onClick={() => void handleSaveBatch()}
                            disabled={batchActionLoading}
                          >
                            Save batch
                          </button>
                        </div>
                        {batchActionMessage && <div className="alert success">{batchActionMessage}</div>}
                        {batchActionError && <div className="alert error">{batchActionError}</div>}
                      </>
                    ) : (
                      <div className="hint">Select a batch to edit expiry or set quantity.</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
