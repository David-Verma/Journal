import React from 'react';
import { X } from 'lucide-react';

export default function Modal({ title, subtitle, onClose, children, className = '' }) {
  return (
    <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={`modal ${className}`.trim()}>
        <div className="modal-head">
          <div><h2>{title}</h2><p>{subtitle}</p></div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog"><X/></button>
        </div>
        {children}
      </div>
    </div>
  );
}
