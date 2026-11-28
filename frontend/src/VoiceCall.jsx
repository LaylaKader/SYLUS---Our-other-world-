import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Send, SkipForward, X } from 'lucide-react';

function CallDuration({ startedAt }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!startedAt) return;
    const tick = () => setSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [startedAt]);

  return <span aria-label="Call duration">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>;
}

export default function VoiceCall({
  avatar, incoming, connecting, active, listening, speaking, busy, micPaused, voicePending, ready,
  startedAt, status, error, transcript, lastUtterance, reply, language, onLanguageChange,
  onAnswer, onClose, onEnd, onMicToggle, onFinishSpeaking, onType, onSend, onSkipVoice,
}) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const phase = speaking ? 'speaking' : listening ? 'listening' : 'idle';

  return <dialog className="call-dialog" ref={dialog} aria-labelledby="call-title" onCancel={event => {
    event.preventDefault();
    onClose();
  }}>
    <div className="call-card">
      <button type="button" className="voice-call-close" onClick={onClose} aria-label="Close call"><X size={18}/></button>

      <div className={`call-avatar ${incoming ? 'is-ringing' : ''}`}>
        {avatar ? <img src={avatar} alt=""/> : <span aria-hidden="true">S</span>}
      </div>
      <h2 id="call-title">Sylus</h2>
      <div className="call-indicator">
        {active && <><div className={`call-wave ${phase}`} aria-hidden="true">
          {[0, 1, 2, 3, 4].map(bar => <i key={bar}/>)}
        </div><CallDuration key={startedAt} startedAt={startedAt}/></>}
        {!active && (incoming ? 'Incoming voice call' : 'Private voice call')}
      </div>
      <p className="call-status" role="status">{status || (!ready ? 'Sign in and connect voice in Settings.' : '')}</p>
      {error && <p className="call-error" role="alert">{error}</p>}

      {active ? <>
        <div className="call-caption" aria-live="polite">
          {lastUtterance && <p><strong>You</strong>{lastUtterance}</p>}
          {reply && <p><strong>Sylus</strong>{reply}</p>}
        </div>
        <form className="call-type" onSubmit={event => {
          event.preventDefault();
          onSend(transcript);
        }}>
          <input aria-label="Type in call" value={transcript} placeholder="Type in the call…" maxLength={12000}
            disabled={busy} onChange={event => onType(event.target.value)}/>
          <button type="submit" aria-label="Send typed reply" disabled={busy || !transcript.trim()}><Send size={17}/></button>
        </form>
        <div className="call-controls">
          <button type="button" className="call-control" onClick={onMicToggle} disabled={busy} aria-pressed={micPaused}>
            {micPaused ? <MicOff size={20}/> : <Mic size={20}/>}<span>{micPaused ? 'Unmute' : 'Mute'}</span>
          </button>
          {voicePending && <button type="button" className="call-control" onClick={onSkipVoice}>
            <SkipForward size={20}/><span>Skip audio</span>
          </button>}
          {listening && <button type="button" className="call-control" onClick={onFinishSpeaking}>
            <Send size={20}/><span>Done speaking</span>
          </button>}
          <button type="button" className="call-control call-control-end" onClick={onEnd}><PhoneOff size={20}/><span>End call</span></button>
        </div>
      </> : <>
        <label className="call-language">
          Microphone language
          <select value={language} onChange={onLanguageChange} disabled={connecting}>
            <option value="en-IN">English · South Asia</option>
            <option value="en-US">English · US</option>
            <option value="en-GB">English · UK</option>
            <option value="bn-BD">বাংলা · বাংলাদেশ</option>
          </select>
        </label>
        <div className="call-controls">
          {incoming && <button type="button" className="call-control call-control-end" onClick={onClose}>
            <PhoneOff size={20}/><span>Decline</span>
          </button>}
          <button type="button" className="call-control call-control-answer" disabled={!ready || connecting} onClick={onAnswer}>
            <Phone size={20}/><span>{incoming ? 'Answer' : 'Call Sylus'}</span>
          </button>
        </div>
      </>}
      <details className="call-privacy">
        <summary>Call privacy</summary>
        <p>Your browser transcribes your speech. The app saves the text in your call history.</p>
      </details>
    </div>
  </dialog>;
}
