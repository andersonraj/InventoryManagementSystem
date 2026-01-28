import { useEffect, useState } from 'react';
import { deleteIncident, fetchIncidents, updateIncidentStatus } from '../../lib/api';
import { resolveAssetUrl } from '../../lib/assets';
import { useRealtime } from '../../lib/realtime';
import type { Incident, IncidentStatus } from '../../lib/types';

export default function AdminIncidentsPage() {
  const { lastEvent } = useRealtime();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const response = await fetchIncidents();
      setIncidents(response.incidents);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load incidents');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (lastEvent?.event === 'incident.created') {
      void load();
    }
  }, [lastEvent]);

  const updateStatus = async (id: string, status: IncidentStatus) => {
    await updateIncidentStatus(id, status);
    await load();
  };

  const handleDelete = async (id: string) => {
    const confirmed = window.confirm('Delete this incident and all photos? This cannot be undone.');
    if (!confirmed) return;
    try {
      await deleteIncident(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete incident');
    }
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h2>Incident Management</h2>
          <p>Review staff reports and update status.</p>
        </div>
      </div>

      <section className="card">
        {error && <div className="alert error">{error}</div>}
        <div className="list">
          {incidents.map((incident) => (
            <div key={incident.id} className="incident-row">
              <div>
                <div className="product-name">{incident.type || 'General'} - {incident.status}</div>
                <div className="product-meta">{incident.note}</div>
                <div className="product-meta">{new Date(incident.createdAt).toLocaleString()}</div>
              </div>
              <div className="row">
                <select
                  value={incident.status}
                  onChange={(event) => void updateStatus(incident.id, event.target.value as IncidentStatus)}
                >
                  <option value="OPEN">Open</option>
                  <option value="IN_REVIEW">In review</option>
                  <option value="CLOSED">Closed</option>
                </select>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => void handleDelete(incident.id)}
                >
                  Delete
                </button>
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
            </div>
          ))}
          {incidents.length === 0 && (
            <div className="empty-state">
              <div className="empty-title">No incidents</div>
              <div className="empty-subtitle">Reports will appear here.</div>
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
