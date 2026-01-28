import { useEffect, useState } from 'react';
import { fetchCategories, fetchIncidents, fetchProducts, fetchTransactions } from '../../lib/api';
import { useRealtime } from '../../lib/realtime';
import type { Category, Incident, Product, Transaction } from '../../lib/types';

export default function AdminDashboardPage() {
  const { lastEvent } = useRealtime();
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);

  const load = async () => {
    const [cat, prod, tx, inc] = await Promise.all([
      fetchCategories(true),
      fetchProducts('', true),
      fetchTransactions({ limit: 10 }),
      fetchIncidents({ status: 'OPEN' })
    ]);
    setCategories(cat.categories);
    setProducts(prod.products);
    setTransactions(tx.transactions);
    setIncidents(inc.incidents);
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!lastEvent) return;
    if (
      lastEvent.event === 'transaction.created' ||
      lastEvent.event === 'incident.created' ||
      lastEvent.event.startsWith('category.')
    ) {
      void load();
    }
  }, [lastEvent]);

  const lowStock = products.filter((product) => (product.stock ?? 0) <= 5).slice(0, 6);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Admin Dashboard</h2>
          <p>Live overview of inventory and activity.</p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="card stat-card">
          <div className="stat-label">Products</div>
          <div className="stat-value">{products.length}</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">Categories</div>
          <div className="stat-value">{categories.length}</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">Open incidents</div>
          <div className="stat-value">{incidents.length}</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">Recent moves</div>
          <div className="stat-value">{transactions.length}</div>
        </div>
      </div>

      <div className="grid-two">
        <section className="card">
          <h3>Low stock</h3>
          {lowStock.length === 0 ? (
            <div className="empty-state">
              <div className="empty-title">No low stock alerts</div>
              <div className="empty-subtitle">All items above threshold.</div>
            </div>
          ) : (
            <div className="list">
              {lowStock.map((product) => (
                <div key={product.id} className="list-row">
                  <div>
                    <div className="product-name">{product.name}</div>
                    <div className="product-meta">{product.category?.name || 'Unassigned'}</div>
                  </div>
                  <div className="stock-pill">{product.stock ?? 0}</div>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="card">
          <h3>Latest incidents</h3>
          {incidents.slice(0, 5).map((incident) => (
            <div key={incident.id} className="list-row">
              <div>
                <div className="product-name">{incident.type || 'General'} - {incident.status}</div>
                <div className="product-meta">{incident.note}</div>
              </div>
              <div className="product-meta">{new Date(incident.createdAt).toLocaleDateString()}</div>
            </div>
          ))}
          {incidents.length === 0 && (
            <div className="empty-state">
              <div className="empty-title">No incidents</div>
              <div className="empty-subtitle">Staff reports will show here.</div>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <h3>Recent transactions</h3>
        <div className="table">
          <div className="table-row header">
            <div>Time</div>
            <div>Product</div>
            <div>Kind</div>
            <div>Qty</div>
            <div>User</div>
          </div>
          {transactions.map((tx) => (
            <div key={tx.id} className="table-row">
              <div>{new Date(tx.createdAt).toLocaleString()}</div>
              <div>{tx.product?.name || '-'}</div>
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
