import { useEffect, useState } from 'react';
import { fetchProducts, fetchTransactions, fetchUsers } from '../../lib/api';
import type { Product, Transaction, User } from '../../lib/types';

export default function AdminAuditPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [filters, setFilters] = useState({
    userId: '',
    productId: '',
    kind: ''
  });
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const load = async () => {
    const [tx, userList, prodList] = await Promise.all([
      fetchTransactions(),
      fetchUsers(),
      fetchProducts('', true)
    ]);
    setTransactions(tx.transactions);
    setUsers(userList.users);
    setProducts(prodList.products);
  };

  useEffect(() => {
    void load();
  }, []);

  const applyFilters = async () => {
    const response = await fetchTransactions({
      userId: filters.userId || undefined,
      productId: filters.productId || undefined,
      kind: (filters.kind as 'IN' | 'OUT' | 'ADJUST') || undefined,
      from: from || undefined,
      to: to || undefined
    });
    setTransactions(response.transactions);
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Audit Log</h2>
          <p>Filter stock movements by user, product, and date.</p>
        </div>
      </div>

      <section className="card">
        <div className="form-grid">
          <label className="field">
            <span>User</span>
            <select value={filters.userId} onChange={(event) => setFilters({ ...filters, userId: event.target.value })}>
              <option value="">All</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.username}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Product</span>
            <select value={filters.productId} onChange={(event) => setFilters({ ...filters, productId: event.target.value })}>
              <option value="">All</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Kind</span>
            <select value={filters.kind} onChange={(event) => setFilters({ ...filters, kind: event.target.value })}>
              <option value="">All</option>
              <option value="IN">Inbound</option>
              <option value="OUT">Outbound</option>
              <option value="ADJUST">Adjust</option>
            </select>
          </label>
          <label className="field">
            <span>From</span>
            <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="field">
            <span>To</span>
            <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
          <button className="button primary" type="button" onClick={() => void applyFilters()}>
            Apply filters
          </button>
        </div>
      </section>

      <section className="card">
        <div className="table">
          <div className="table-row header five-col">
            <div>Time</div>
            <div>Product</div>
            <div>Kind</div>
            <div>Qty</div>
            <div>Note</div>
            <div>User</div>
          </div>
          {transactions.map((tx) => (
            <div key={tx.id} className="table-row five-col">
              <div>{new Date(tx.createdAt).toLocaleString()}</div>
              <div>{tx.product?.name || '-'}</div>
              <div>{tx.kind}</div>
              <div>{tx.qty}</div>
              <div>{tx.note || '-'}</div>
              <div>{tx.user?.username || '-'}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
