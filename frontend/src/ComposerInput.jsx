import React, { useSyncExternalStore } from 'react';
import { Send } from 'lucide-react';

export function createComposerDraft() {
  let value = '';
  const listeners = new Set();
  return {
    get: () => value,
    set(next) {
      const updated = typeof next === 'function' ? next(value) : next;
      if (updated === value) return;
      value = updated;
      listeners.forEach(listener => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export default function ComposerInput({ draft, disabled, placeholder, hint, onTyping }) {
  const value = useSyncExternalStore(draft.subscribe, draft.get);
  return <>
    <textarea
      aria-label="Message Sylus"
      value={value}
      onChange={event => {
        const text = event.target.value;
        draft.set(text);
        onTyping(text);
      }}
      placeholder={placeholder}
      rows={1}
      disabled={disabled}
      onKeyDown={event => {
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        event.currentTarget.form.requestSubmit();
      }}
    />
    <div className="composer-actions">
      <span className="composer-hint">{hint}</span>
      <button className="send-button" type="submit" disabled={disabled || !value.trim()} aria-label="Send message">
        <Send size={16}/>
      </button>
    </div>
  </>;
}
