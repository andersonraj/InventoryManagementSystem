import { useEffect, useState } from 'react';
import { createUser, deleteUser, fetchUsers, updateUser } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import type { User } from '../../lib/types';

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'STAFF'>('STAFF');
  const [resetMap, setResetMap] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const response = await fetchUsers();
    setUsers(response.users);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async () => {
    setError(null);
    try {
      await createUser({ username: username.trim(), password, role });
      setUsername('');
      setPassword('');
      setRole('STAFF');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  };

  const handleReset = async (id: string) => {
    setError(null);
    const newPassword = resetMap[id];
    if (!newPassword) return;
    try {
      await updateUser(id, { password: newPassword });
      setResetMap((prev) => ({ ...prev, [id]: '' }));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  const toggleActive = async (user: User) => {
    setError(null);
    try {
      await updateUser(user.id, { isActive: !user.isActive });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleDelete = async (user: User) => {
    if (currentUser?.id === user.id) {
      setError('You cannot delete your own account.');
      return;
    }

    const confirmed = window.confirm(
      'Delete this user and all related data? This cannot be undone.'
    );
    if (!confirmed) return;

    setError(null);
    try {
      await deleteUser(user.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Users</h2>
          <p>Create staff IDs and manage access.</p>
        </div>
      </div>

      <section className="card">
        <h3>Create user</h3>
        <div className="form-grid">
          <label className="field">
            <span>Username</span>
            <input value={username} onChange={(event) => setUsername(event.target.value)} />
          </label>
          <label className="field">
            <span>Password</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <label className="field">
            <span>Role</span>
            <select value={role} onChange={(event) => setRole(event.target.value as 'ADMIN' | 'STAFF')}>
              <option value="ADMIN">Admin</option>
              <option value="STAFF">Staff</option>
            </select>
          </label>
          <button className="button primary" type="button" onClick={() => void handleCreate()}>
            Create
          </button>
        </div>
        {error && <div className="alert error">{error}</div>}
      </section>

      <section className="card">
        <h3>All users</h3>
        <div className="list">
          {users.map((user) => (
            <div key={user.id} className={`list-row ${user.isActive ? '' : 'muted'}`}>
              <div>
                <div className="product-name">{user.username}</div>
                <div className="product-meta">{user.role} - {user.isActive ? 'Active' : 'Inactive'}</div>
              </div>
              <div className="row wrap">
                <input
                  type="password"
                  placeholder="New password"
                  value={resetMap[user.id] ?? ''}
                  onChange={(event) =>
                    setResetMap((prev) => ({ ...prev, [user.id]: event.target.value }))
                  }
                />
                <button className="button ghost" type="button" onClick={() => void handleReset(user.id)}>
                  Reset
                </button>
                <button className="button ghost" type="button" onClick={() => void toggleActive(user)}>
                  {user.isActive ? 'Deactivate' : 'Activate'}
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => void handleDelete(user)}
                  disabled={currentUser?.id === user.id}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
