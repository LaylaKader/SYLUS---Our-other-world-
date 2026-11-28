import React from 'react';

export default function SectionHeader({ title, description, children }) {
  return <header className="section-header">
    <div>
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
    {children && <div className="section-header-actions">{children}</div>}
  </header>;
}
