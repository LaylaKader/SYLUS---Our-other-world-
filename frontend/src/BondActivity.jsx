import React, { useState } from 'react';

const sides = [['you', 'You'], ['sylus', 'Sylus']];
const dayLabel = date => new Intl.DateTimeFormat(undefined, {
  weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
}).format(new Date(date));

export default function BondActivity({ activity }) {
  const [selection, setSelection] = useState(null);
  if (!activity?.length) return null;
  const days = activity.slice(-7);
  const earlier = activity.slice(0, -7);
  const selected = days.find(day => day.date === selection) || days.at(-1);
  const peak = Math.max(1, ...days.flatMap(day => [day.you, day.sylus]));
  return <section className="bond-activity">
    <header><h2>Between you lately</h2><p>Last 7 days · Texts and voice turns</p></header>
    <div className="bond-activity-people">
      {sides.map(([key, label]) => {
        const total = days.reduce((sum, day) => sum + day[key], 0);
        const change = total - earlier.reduce((sum, day) => sum + day[key], 0);
        return <div key={key} className={key}>
          <span>{label}</span><strong>{total}</strong>
          <small>{change > 0 ? '+' : ''}{change} vs previous 7 days</small>
        </div>;
      })}
    </div>
    <div className="bond-activity-days" aria-label="Select a day to see activity">
      {days.map(day => <button key={day.date} type="button" aria-pressed={day.date === selected.date}
        aria-label={dayLabel(day.date)} onClick={() => setSelection(day.date)}>
        <span className="bond-activity-bars" aria-hidden="true">
          {sides.map(([key]) => <i key={key} className={key} style={{ height: `${day[key] ? Math.max(12, 100 * day[key] / peak) : 0}%` }}/>)}
        </span>
        <span>{day.date.substring(8)}</span>
      </button>)}
    </div>
    <p className="bond-activity-detail" aria-live="polite">{dayLabel(selected.date)} · You {selected.you} · Sylus {selected.sylus} · {selected.calls} {selected.calls === 1 ? 'call' : 'calls'}</p>
  </section>;
}
