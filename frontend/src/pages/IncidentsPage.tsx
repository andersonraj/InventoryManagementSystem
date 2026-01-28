import { useEffect, useState } from 'react';
import { createIncident, fetchIncidentSummary, uploadIncidentPhoto } from '../lib/api';
import { resolveAssetUrl } from '../lib/assets';
import { useRealtime } from '../lib/realtime';
import type { Incident } from '../lib/types';

const incidentTypes = [
  { value: 'DAMAGE', label: 'Damage' },
  { value: 'MISSING', label: 'Missing' },
  { value: 'OTHER', label: 'Other' }
];

export default function IncidentsPage() {
  const { lastEvent } = useRealtime();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [type, setType] = useState('OTHER');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  const loadIncidents = async () => {
    try {
      const response = await fetchIncidentSummary(50);
      setIncidents(response.incidents);
    } catch (_error) {
      // Ignore load failures.
    }
  };

  useEffect(() => {
    void loadIncidents();
  }, []);

  useEffect(() => {
    if (lastEvent?.event === 'incident.created') {
      void loadIncidents();
    }
  }, [lastEvent]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      const created = await createIncident({ type: type as 'DAMAGE' | 'MISSING' | 'OTHER', note: note.trim() });
      if (file) {
        await uploadIncidentPhoto(created.incident.id, file);
      }
      setNote('');
      setFile(null);
      setMessage('Incident created.');
      await loadIncidents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create incident');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Incidents</h2>
          <p>Report issues with photos and notes.</p>
        </div>
      </div>

      <section className="card">
        <h3>New incident</h3>
        <form onSubmit={handleSubmit} className="form-grid">
          <label className="field">
            <span>Type</span>
            <select value={type} onChange={(event) => setType(event.target.value)}>
              {incidentTypes.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field full">
            <span>Note</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} required />
          </label>
          <label className="field">
            <span>Photo</span>
            <input type="file" accept="image/*" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <button className="button primary" type="submit" disabled={loading}>
            {loading ? 'Submitting...' : 'Submit incident'}
          </button>
        </form>
        {message && <div className="alert success">{message}</div>}
        {error && <div className="alert error">{error}</div>}
      </section>

      <section className="card">
        <h3>Recent incidents (all staff)</h3>
        <div className="grid-list">
          {incidents.map((incident) => (
            <div key={incident.id} className="incident-row">
              <div>
                <div className="product-name">{incident.type || 'General'} - {incident.status}</div>
                <div className="product-meta">Reported by {incident.createdBy?.username || 'Unknown'}</div>
                <div className="product-meta">{new Date(incident.createdAt).toLocaleString()}</div>
                <div className="product-meta">{incident.note}</div>
              </div>
              {incident.photos?.[0] && (
                <img
                  src={resolveAssetUrl(incident.photos[0].filePath)}
                  alt="Incident"
                  className="incident-photo"
                  role="button"
                  tabIndex={0}
                  onClick={() => setPreviewSrc(resolveAssetUrl(incident.photos?.[0]?.filePath ?? ''))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setPreviewSrc(resolveAssetUrl(incident.photos?.[0]?.filePath ?? ''));
                    }
                  }}
                />
              )}
            </div>
          ))}
          {incidents.length === 0 && (
            <div className="empty-state">
              <div className="empty-title">No incidents yet</div>
              <div className="empty-subtitle">Your reports will appear here.</div>
            </div>
          )}
        </div>
      </section>

      {previewSrc && (
        <div className="modal-backdrop" onClick={() => setPreviewSrc(null)}>
          <div className="modal image-modal" onClick={(event) => event.stopPropagation()}>
            <div className="row wrap modal-header">
              <div className="product-name">Incident photo</div>
              <button className="button ghost" type="button" onClick={() => setPreviewSrc(null)}>
                Close
              </button>
            </div>
            <img src={previewSrc} alt="Incident full" className="modal-image" />
          </div>
        </div>
      )}
    </div>
  );
}
