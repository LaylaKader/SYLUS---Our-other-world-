import React, { useEffect, useState } from 'react';

const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const formatMessageDate = (date, timeZone) =>
  new Intl.DateTimeFormat(undefined, { timeZone, dateStyle: 'medium' }).format(new Date(date));
export const formatMessageTime = (date, timeZone) =>
  new Intl.DateTimeFormat(undefined, { timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(date));

export function ConversationClock({ context }) {
  const [clock, setClock] = useState(Date.now);
  const [sync, setSync] = useState(null);
  useEffect(() => {
    setSync(context?.now_utc ? Date.parse(context.now_utc) - Date.now() : null);
  }, [context?.now_utc]);
  useEffect(() => {
    const interval = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);
  if (!context?.timezone) return null;
  const now = clock + (sync || 0);
  const local = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: context.timezone, year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', hourCycle: 'h23'
    }).formatToParts(now).map(part => [part.type, part.value])
  );
  // Add to the local wall time, including when a DST change falls between clocks.
  const n109 = Date.UTC(local.year, local.month - 1, local.day,
    Number(local.hour) + (context.n109_timezone_offset_hours ?? 2), local.minute);
  const localClock = formatMessageTime(now, context.timezone);
  const n109Clock = formatMessageTime(n109, 'UTC');
  const localDate = formatMessageDate(now, context.timezone);
  const n109Date = formatMessageDate(n109, 'UTC');

  return <div className="chat-clocks" aria-label="Local and N109 time">
    <div className="chat-clock" title={`${localDate} · ${context.timezone}`}>Your time <strong>{localClock}</strong></div>
    <div className="chat-clock" title={n109Date}>N109 <strong>{n109Clock}{n109Date !== localDate && <sup aria-label="next day"> +1 day</sup>}</strong></div>
  </div>;
}

export function OwnerTimezone({ apiUrl, headers, context, onUpdate }) {
  const [value, setValue] = useState(context.timezone);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setStatus('');
    try {
      const response = await fetch(apiUrl.replace(/\/$/, '') + '/v1/time-context', {
        method: 'PATCH', headers, credentials: 'include', body: JSON.stringify({ timezone: value.trim() })
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(typeof result.detail === 'string' ? result.detail : 'Could not save your timezone.');
      }
      onUpdate(await response.json());
      setStatus('Timezone saved');
    } catch (error) {
      setStatus(error.message || 'Could not save your timezone.');
    } finally {
      setSaving(false);
    }
  }

  return <form className="settings-card" id="settings-time" tabIndex={-1} onSubmit={save}>
    <div className="settings-title"><h2>Conversation time</h2></div>
    <label className="field-label" htmlFor="owner-timezone">YOUR TIMEZONE</label>
    <input id="owner-timezone" className="settings-input" value={value} onChange={event => setValue(event.target.value)}
      autoCapitalize="none" spellCheck={false} maxLength={100} required/>
    <p className="field-help">Sylus uses this time for your plans and check-ins. His N109 clock runs two hours ahead.</p>
    <div className="settings-actions">
      <button type="button" className="secondary-button" onClick={() => setValue(browserTimezone())} disabled={saving}>Use device timezone</button>
      <button type="submit" className="primary-button" disabled={saving || !value.trim() || value.trim() === context.timezone}>{saving ? 'Saving…' : 'Save timezone'}</button>
    </div>
    <p className="field-help" role="status">{status}</p>
  </form>;
}
