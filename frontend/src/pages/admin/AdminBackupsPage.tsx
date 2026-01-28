import { useState } from 'react';
import { API_BASE_URL } from '../../lib/api';

const exports = [
  {
    label: 'Categories',
    json: '/admin/exports/categories',
    csv: '/admin/exports/categories.csv',
    xlsx: '/admin/exports/categories.xlsx',
    fileBase: 'categories'
  },
  {
    label: 'Products',
    json: '/admin/exports/products',
    csv: '/admin/exports/products.csv',
    xlsx: '/admin/exports/products.xlsx',
    fileBase: 'products'
  },
  {
    label: 'Transactions',
    json: '/admin/exports/transactions',
    csv: '/admin/exports/transactions.csv',
    xlsx: '/admin/exports/transactions.xlsx',
    fileBase: 'transactions'
  },
  {
    label: 'Incidents',
    json: '/admin/exports/incidents',
    csv: '/admin/exports/incidents.csv',
    xlsx: '/admin/exports/incidents.xlsx',
    fileBase: 'incidents'
  },
  {
    label: 'Users',
    json: '/admin/exports/users',
    csv: '/admin/exports/users.csv',
    xlsx: '/admin/exports/users.xlsx',
    fileBase: 'users'
  }
];

export default function AdminBackupsPage() {
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const downloadExport = async (path: string, fallbackName: string) => {
    setDownloading(path);
    setDownloadError(null);

    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${API_BASE_URL}${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined
      });

      if (!response.ok) {
        throw new Error('Download failed.');
      }

      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition');
      const match = disposition?.match(/filename=\"([^\"]+)\"/);
      const filename = match?.[1] ?? fallbackName;
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Backups & Export</h2>
          <p>Download JSON or CSV exports or run database backups.</p>
        </div>
      </div>

      <section className="card">
        <h3>Quick exports</h3>
        {downloadError && <div className="alert error">{downloadError}</div>}
        <div className="list">
          {exports.map((item) => (
            <div key={item.label} className="list-row">
              <div>
                <div className="product-name">{item.label}</div>
                <div className="product-meta">Download JSON or CSV</div>
              </div>
              <div className="row">
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => void downloadExport(item.json, `${item.fileBase}.json`)}
                  disabled={downloading === item.json}
                >
                  JSON
                </button>
                <button
                  className="button primary"
                  type="button"
                  onClick={() => void downloadExport(item.csv, `${item.fileBase}.csv`)}
                  disabled={downloading === item.csv}
                >
                  CSV
                </button>
                <button
                  className="button primary"
                  type="button"
                  onClick={() => void downloadExport(item.xlsx, `${item.fileBase}.xlsx`)}
                  disabled={downloading === item.xlsx}
                >
                  XLSX
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h3>Full database backup</h3>
        <p>Run this on the hub server to capture the entire Postgres database:</p>
        <pre className="code-block">pg_dump -U inventory -h localhost -d inventorydb -f inventory_backup.sql</pre>
      </section>
    </div>
  );
}
