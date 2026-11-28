import React, { useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, X } from 'lucide-react';

export default function GalleryImages({ images }) {
  const [selected, setSelected] = useState(null);
  const activeIndex = images.findIndex(item => item.id === selected);
  const active = images[activeIndex];
  const dialog = useRef(null);

  useEffect(() => {
    const panel = dialog.current;
    if (active && !panel.open) panel.showModal();
    else if (!active && panel.open) panel.close();
  }, [active]);

  function move(step) {
    const next = images[activeIndex + step];
    if (next) setSelected(next.id);
  }

  return <>
    {images.length ? <div className="gallery-grid">
      {images.map((item, index) => <figure className="gallery-image-card" key={item.id}>
        <button type="button" className="gallery-image-open" onClick={() => setSelected(item.id)}
          aria-label={`Open image ${index + 1}`}>
          <img src={item.media_url} alt="" loading="lazy"/>
        </button>
        {item.text && <figcaption>{item.text}</figcaption>}
      </figure>)}
    </div> : <div className="gallery-empty"><Camera size={26}/><h2>No saved images yet</h2>
      <p>Images you share or create will appear here.</p></div>}
    <dialog className="gallery-viewer" ref={dialog} aria-label="Gallery image" onClose={() => setSelected(null)}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft') move(-1);
        if (event.key === 'ArrowRight') move(1);
      }}>
      {active && <>
        <div className="gallery-viewer-controls">
          <span>{activeIndex + 1} / {images.length}</span>
          <button type="button" aria-label="Previous image" onClick={() => move(-1)} disabled={activeIndex === 0}><ChevronLeft size={20}/></button>
          <button type="button" aria-label="Next image" onClick={() => move(1)} disabled={activeIndex === images.length - 1}><ChevronRight size={20}/></button>
          <button type="button" aria-label="Close image" onClick={() => setSelected(null)}><X size={20}/></button>
        </div>
        <img src={active.media_url} alt={active.text || 'Shared image'}/>
        {active.text && <p>{active.text}</p>}
      </>}
    </dialog>
  </>;
}
