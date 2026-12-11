import { useEffect, useState } from "react";
import { ClipboardList } from "lucide-react";
import { formatClock, formatDayLabel, friendlyError, loadPeople, type PersonRow } from "../lib/chat";
import { describeAudit, type AuditEntry } from "../lib/discord";
import { listAuditLog } from "../lib/social";

/** The last 90 days of moderation activity for one server. Only people who manage the server can load it. */
export function AuditLog({ serverId }: { serverId: string }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [people, setPeople] = useState<Record<string, PersonRow>>({});
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add(rows: AuditEntry[]) {
    const ids = rows.flatMap((row) => [row.actor_id, row.target_user]).filter((id): id is string => Boolean(id));
    const missing = [...new Set(ids)].filter((id) => !people[id]);
    if (missing.length > 0) {
      try {
        const loaded = await loadPeople(missing);
        setPeople((current) => ({ ...current, ...Object.fromEntries(loaded.map((p) => [p.id, p])) }));
      } catch {
        // Names fall back to "Someone"; the log itself still shows.
      }
    }
  }

  useEffect(() => {
    let cancelled = false;
    setEntries(null);
    listAuditLog(serverId)
      .then(async (rows) => {
        if (cancelled) return;
        await add(rows);
        setEntries(rows);
        setMore(rows.length >= 50);
      })
      .catch((failure) => { if (!cancelled) { setError(friendlyError(failure)); setEntries([]); } });
    return () => { cancelled = true; };
    // `add` reads `people` only to skip names we already have.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId]);

  async function loadMore() {
    const last = entries?.[entries.length - 1];
    if (!last || busy) return;
    setBusy(true);
    try {
      const rows = await listAuditLog(serverId, last.id);
      await add(rows);
      setEntries((current) => [...(current ?? []), ...rows]);
      setMore(rows.length >= 50);
    } catch (failure) {
      setError(friendlyError(failure));
    } finally {
      setBusy(false);
    }
  }

  const nameOf = (id: string | null) => {
    const person = id ? people[id] : undefined;
    return person?.display_name || person?.username || "Someone";
  };

  return (
    <div className="stack-sm">
      {error && <div className="banner banner-error" role="alert">{error}</div>}
      {entries === null && !error && <div className="tools-skeleton skeleton" aria-busy="true" />}
      {entries?.length === 0 && !error && (
        <div className="tools-empty">
          <ClipboardList size={26} aria-hidden="true" />
          <h3>Nothing to show yet</h3>
          <p>Kicks, timeouts, role changes and other moderation will appear here.</p>
        </div>
      )}
      {entries && entries.length > 0 && (
        <ul className="group audit-list">
          {entries.map((entry) => (
            <li key={entry.id} className="audit-item">
              <p>{describeAudit(entry, nameOf)}</p>
              <time dateTime={entry.created_at}>{formatDayLabel(entry.created_at)} · {formatClock(entry.created_at)}</time>
            </li>
          ))}
        </ul>
      )}
      {more && <button type="button" className="btn btn-gray btn-block" onClick={() => void loadMore()} disabled={busy}>{busy ? "Loading…" : "Show older"}</button>}
    </div>
  );
}
