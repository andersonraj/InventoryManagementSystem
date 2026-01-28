import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchProducts } from '../lib/api';
import type { Product } from '../lib/types';

export default function SearchPage() {
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async (value: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchProducts(value, true);
      setProducts(response.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runSearch('');
  }, []);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Search Inventory</h2>
          <p>Find products by name, SKU, or barcode.</p>
        </div>
        <div className="search-bar">
          <input
            type="text"
            placeholder="Search products"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void runSearch(query);
              }
            }}
          />
          <button className="button primary" type="button" onClick={() => void runSearch(query)} disabled={loading}>
            Search
          </button>
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}

      <section className="card">
        <div className="table">
          <div className="table-row header six-col">
            <div>Sl No</div>
            <div>Barcode</div>
            <div>Category</div>
            <div>Name</div>
            <div>Qty</div>
            <div>Expiry</div>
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
                expiry = summary.batchCount > 1 ? `No expiry (+${summary.batchCount - 1})` : 'No expiry';
              }
            }
            return (
              <Link
                key={product.id}
                to={`/product/${product.id}`}
                className="table-row six-col clickable"
              >
                <div>{index + 1}</div>
                <div>{barcode}</div>
                <div>{product.category?.name || 'Unassigned'}</div>
                <div>{product.name}</div>
                <div>{product.stock ?? 0}</div>
                <div>{expiry}</div>
              </Link>
            );
          })}
        </div>
        {!loading && products.length === 0 && (
          <div className="empty-state">
            <div className="empty-title">No products found</div>
            <div className="empty-subtitle">Try a different keyword.</div>
          </div>
        )}
      </section>
    </div>
  );
}
