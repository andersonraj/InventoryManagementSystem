import { useEffect, useState } from 'react';
import { createCategory, deactivateCategory, fetchCategories, updateCategory } from '../../lib/api';
import { useRealtime } from '../../lib/realtime';
import type { Category } from '../../lib/types';

export default function AdminCategoriesPage() {
  const { lastEvent } = useRealtime();
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const response = await fetchCategories(true);
    setCategories(response.categories);
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!lastEvent) return;
    if (lastEvent.event.startsWith('category.')) {
      void load();
    }
  }, [lastEvent]);

  const handleCreate = async () => {
    setError(null);
    try {
      await createCategory(name.trim());
      setName('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  };

  const handleRename = async (id: string) => {
    setError(null);
    try {
      await updateCategory(id, { name: editName.trim() });
      setEditId(null);
      setEditName('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleDeactivate = async (id: string) => {
    setError(null);
    try {
      await deactivateCategory(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deactivate failed');
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Categories</h2>
          <p>Manage inventory categories for tablets.</p>
        </div>
      </div>

      <section className="card">
        <h3>Add category</h3>
        <div className="row">
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Category name"
          />
          <button className="button primary" type="button" onClick={() => void handleCreate()} disabled={!name.trim()}>
            Add
          </button>
        </div>
        {error && <div className="alert error">{error}</div>}
      </section>

      <section className="card">
        <h3>All categories</h3>
        <div className="list">
          {categories.map((category) => (
            <div key={category.id} className={`list-row ${category.isActive ? '' : 'muted'}`}>
              {editId === category.id ? (
                <input
                  type="text"
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                />
              ) : (
                <div>
                  <div className="product-name">{category.name}</div>
                  <div className="product-meta">{category.isActive ? 'Active' : 'Inactive'}</div>
                </div>
              )}
              <div className="row">
                {editId === category.id ? (
                  <button className="button primary" type="button" onClick={() => void handleRename(category.id)}>
                    Save
                  </button>
                ) : (
                  <button
                    className="button ghost"
                    type="button"
                    onClick={() => {
                      setEditId(category.id);
                      setEditName(category.name);
                    }}
                  >
                    Rename
                  </button>
                )}
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => void handleDeactivate(category.id)}
                  disabled={!category.isActive}
                >
                  Deactivate
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
