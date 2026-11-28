import React, { useEffect, useMemo, useRef, useState } from 'react';
import StickerStudio from './StickerStudio.jsx';
import Journal from './Journal.jsx';
import VoiceCall from './VoiceCall.jsx';
import BondActivity from './BondActivity.jsx';
import SectionHeader from './SectionHeader.jsx';
import GalleryImages from './GalleryImages.jsx';
import ComposerInput, { createComposerDraft } from './ComposerInput.jsx';
import { ConversationClock, OwnerTimezone } from './ConversationClock.jsx';
import RingtoneStudio, { getStoredRingtone } from './RingtoneStudio.jsx';
import {ArrowLeft, Bell, BookHeart, Camera, ChevronDown, CircleHelp, Crown, Heart, Image, LockKeyhole, Menu, MessageCircle, MoreHorizontal, Settings, ShieldCheck, Sparkles, Star, X, RefreshCw, Phone, History, Volume2, Trash2, Headphones, Music2, NotebookPen} from 'lucide-react';

const API_BASE = import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? window.location.origin : '');
const fallbackStickerOptions = [
  { id: 'waiting', label: 'Waiting…', col: 0, row: 0 },
  { id: 'peeking', label: 'Peeking', col: 1, row: 0 },
  { id: 'sneaky', label: 'Sneaky', col: 2, row: 0 },
  { id: 'mischief', label: 'Mischief', col: 0, row: 1 },
  { id: 'smile', label: 'A little smile', col: 1, row: 1 },
  { id: 'timeout', label: 'Time out', col: 2, row: 1 },
  { id: 'sleepy', label: 'Sleepy', col: 0, row: 2 },
  { id: 'laugh', label: 'Laughing', col: 1, row: 2 },
  { id: 'shocked', label: 'Oh?!', col: 2, row: 2 },
  { id: 'thinking', label: 'Thinking', col: 0, row: 3 },
  { id: 'wave', label: 'Hello', col: 1, row: 3 },
  { id: 'sulk', label: 'Sulking', col: 2, row: 3 },
  { id: 'proud', label: 'Proud', col: 0, row: 4 },
  { id: 'hiding', label: 'Hiding', col: 1, row: 4 },
  { id: 'heart-hug', label: 'A little hug', col: 2, row: 4 },
];
const tabs = [
  { id: 'chat', label: 'Our conversations', icon: MessageCircle },
  { id: 'calls', label: 'Call history', icon: Headphones },
  { id: 'bond', label: 'Bond', icon: Heart },
  { id: 'memories', label: 'Memories', icon: BookHeart },
  { id: 'journal', label: 'Journal', icon: NotebookPen },
  { id: 'gallery', label: 'Gallery', icon: Image },
  { id: 'stickers', label: 'Sticker Studio', icon: Sparkles },
  { id: 'sounds', label: 'Sound Studio', icon: Music2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function cleanAssistantText(value) {
  let candidate = String(value || '').trim();
  // Repair historical replies that were stored as a bare JSON array instead of bubbles.
  try {
    const direct = JSON.parse(candidate);
    if (Array.isArray(direct)) {
      const parts = direct.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim());
      if (parts.length) return parts.join('\n\n').replace(/([.!?])(?=[A-Z][a-z])/g, '$1 ');
    }
    if (typeof direct === 'string' && direct.trim()) candidate = direct.trim();
  } catch {}
  for (let pass = 0; pass < 3; pass += 1) {
    const cleaned = candidate.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) { candidate = cleaned; break; }
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1));
      if (typeof parsed === 'string') { candidate = parsed.trim(); continue; }
      if (Array.isArray(parsed?.messages)) {
        const parts = parsed.messages.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim());
        if (parts.length) return parts.join('\n\n');
      }
      const single = parsed?.response || parsed?.reply || parsed?.content || parsed?.text || parsed?.[''];
      const onlyValue = Object.keys(parsed || {}).length === 1 ? Object.values(parsed)[0] : null;
      const unwrapped = typeof single === 'string' && single.trim() ? single : onlyValue;
      if (typeof unwrapped === 'string' && unwrapped.trim()) { candidate = unwrapped.trim(); continue; }
      candidate = cleaned;
      break;
    } catch { candidate = cleaned; break; }
  }
  return candidate.replace(/([.!?])(?=[A-Z][a-z])/g, '$1 ');
}

const MEMORY_SHELVES = ['About Umi', 'People & family', 'Preferences', 'Work & ambitions', 'Our shared history', 'Sylus & N109', 'Promises & plans', 'Everything'];
function memoryShelf(memory) {
  const category = String(memory.category || '').toLowerCase();
  const content = String(memory.content || '').toLowerCase();
  const exact = MEMORY_SHELVES.find(item => item.toLowerCase() === category);
  if (exact) return exact;
  if (/brother|sister|mother|mom|father|dad|family|cousin|friend|grandmother|grandfather/.test(content) || category === 'relationship' && !/sylus|love|together|bond/.test(content)) return 'People & family';
  if (category === 'preference' && !/good night|goodnight|wants? (a |to )?(call|meme|image|picture|song)|needs? (coffee|a hug)|would like a race/.test(content)) return 'Preferences';
  if (category === 'project' || category === 'goal' && /study|research|paper|scholarship|degree|career|code|university|m.sc|phd|learn/.test(content)) return 'Work & ambitions';
  if (category === 'promise') return 'Promises & plans';
  if (category === 'relationship') return 'Our shared history';
  if (category === 'important detail' && /hair|appearance|describes herself|likes kids|good at handling kids|never been to|studying|student|researcher|describes herself as|says she is (cute|shy|loud|careful|innocent)/.test(content)) return 'About Umi';
  if (category === 'important detail' && /sylus|n109|onychinus|mephisto|luke|kieran/.test(content)) return 'Sylus & N109';
  return 'Everything';
}
function audioBufferToWavBlob(buffer) {
  const channels = Math.min(buffer.numberOfChannels, 2);
  const frames = buffer.length;
  const bytesPerSample = 2;
  const dataSize = frames * channels * bytesPerSample;
  const wav = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wav);
  const writeText = (offset, value) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, dataSize, true);
  const channelData = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
  let offset = 44;
  for (let frame = 0; frame < frames; frame += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, channelData[channel][frame]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += bytesPerSample;
    }
  }
  return new Blob([wav], { type: 'audio/wav' });
}

function App() {
  const mainPanel = useRef(null);
  const openOwnerAccess = useRef(false);
  const [active, setActive] = useState('chat');
  const [mobileMenu, setMobileMenu] = useState(false);
  useEffect(() => {
    mainPanel.current?.scrollTo({ top: 0, behavior: 'instant' });
    if (active === 'settings' && openOwnerAccess.current) {
      openOwnerAccess.current = false;
      document.getElementById('settings-access')?.scrollIntoView({ block: 'start' });
    }
  }, [active]);
  const [draft] = useState(createComposerDraft);
  const [stickerPickerOpen, setStickerPickerOpen] = useState(false);
  const [stickerOptions, setStickerOptions] = useState(fallbackStickerOptions);
  const [privateStickers, setPrivateStickers] = useState([]);
  const [stickerPickerTab, setStickerPickerTab] = useState('favorites');
  const [favoriteStickerIds, setFavoriteStickerIds] = useState(() => { try { return JSON.parse(window.localStorage.getItem('sylus-favorite-stickers') || '[]'); } catch { return []; } });

  const [messages, setMessages] = useState([]);
  const [ownerPassword, setOwnerPassword] = useState('');
  const [connected, setConnected] = useState(false);
  const [chatReady, setChatReady] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState('Preview mode · private connection not configured');
  const [apiUrl, setApiUrl] = useState(API_BASE);
  const allStickerOptions = useMemo(() => [...stickerOptions, ...privateStickers.map(item => ({ ...item, src: `${apiUrl.replace(/\/$/, '')}${item.src}`, custom: true }))], [stickerOptions, privateStickers, apiUrl]);
  const stickerById = useMemo(() => Object.fromEntries(allStickerOptions.map(sticker => [sticker.id, sticker])), [allStickerOptions]);
  const [memories, setMemories] = useState([]);
  const [bond, setBond] = useState(null);
  const [proactiveSettings, setProactiveSettings] = useState(null);
  const [callSettings, setCallSettings] = useState(null);
  const [incomingCall, setIncomingCall] = useState(false);
  const [pushStatus, setPushStatus] = useState(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [alertSoundsEnabled, setAlertSoundsEnabled] = useState(() => { try { return window.localStorage.getItem('sylus-alert-sounds') !== 'false'; } catch { return true; } });
  const [alertVolume, setAlertVolume] = useState(() => { try { return Number(window.localStorage.getItem('sylus-alert-volume') ?? 0.55); } catch { return 0.55; } });
  const alertAudioContextRef = useRef(null);
  const callRingtoneRef = useRef({ source: null, token: 0 });
  const [timeContext, setTimeContext] = useState(null);
  const [sending, setSending] = useState(false);
  const [composerNotice, setComposerNotice] = useState('');
  const [replyStatus, setReplyStatus] = useState('');
  const [replyError, setReplyError] = useState('');
  const messageQueue = useRef([]);
  const queueTimer = useRef(null);
  const typingTimer = useRef(null);
  const ownerTypingRef = useRef(false);
  const [ownerTyping, setOwnerTyping] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editingMessageText, setEditingMessageText] = useState('');
  const [messageActionBusy, setMessageActionBusy] = useState(false);
  const imageInputRef = useRef(null);
  const [imagePrompt, setImagePrompt] = useState('');
  const [generatingImage, setGeneratingImage] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [audioBuffers, setAudioBuffers] = useState({});
  const [audioErrors, setAudioErrors] = useState({});
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const [autoReadEnabled, setAutoReadEnabled] = useState(() => { try { return window.localStorage.getItem('sylus-auto-read') === 'true'; } catch { return false; } });
  const autoReadQueueRef = useRef([]);
  const autoReadSeenRef = useRef(new Set());
  const autoReadBaselineRef = useRef(false);
  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const audioContextRef = useRef(null);
  const audioSourceRef = useRef(null);
  const [memoryFormOpen, setMemoryFormOpen] = useState(false);
  const [memoryFilter, setMemoryFilter] = useState('About Umi');
  const [memorySearch, setMemorySearch] = useState('');
  const [memoryCategory, setMemoryCategory] = useState('About Umi');
  const [memoryContent, setMemoryContent] = useState('');
  const [memorySensitivity, setMemorySensitivity] = useState('normal');
  const [editingMemoryId, setEditingMemoryId] = useState(null);
  const [editMemoryCategory, setEditMemoryCategory] = useState('');
  const [editMemoryContent, setEditMemoryContent] = useState('');
  const [editMemorySensitivity, setEditMemorySensitivity] = useState('normal');
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [sylusAvatar, setSylusAvatar] = useState(() => { try { return window.localStorage.getItem('sylus-avatar') || ''; } catch { return ''; } });
  const [umiAvatar, setUmiAvatar] = useState(() => { try { return window.localStorage.getItem('umi-avatar') || ''; } catch { return ''; } });
  const sylusAvatarInput = useRef(null);
  const umiAvatarInput = useRef(null);
  const messageListRef = useRef(null);
  const [callOpen, setCallOpen] = useState(false);
  const [callActive, setCallActive] = useState(false);
  const [callListening, setCallListening] = useState(false);
  const [callBusy, setCallBusy] = useState(false);
  const [callStatus, setCallStatus] = useState('');
  const [callConnecting, setCallConnecting] = useState(false);
  const [callError, setCallError] = useState('');
  const [callMicPaused, setCallMicPaused] = useState(false);
  const [callReply, setCallReply] = useState('');
  const [callVoicePending, setCallVoicePending] = useState(false);
  const callVoiceAbortRef = useRef(null);
  const [callLastUtterance, setCallLastUtterance] = useState('');
  const [callStartedAt, setCallStartedAt] = useState(null);
  const callLifetimeRef = useRef(null);
  const callReady = connected && Boolean((timeContext?.call_ready ?? chatReady) && (timeContext?.call_voice_ready ?? timeContext?.voice_ready));
  const [callTranscript, setCallTranscript] = useState('');
  const [callCorrectionEnabled, setCallCorrectionEnabled] = useState(() => { try { return window.localStorage.getItem('sylus-call-correction') !== 'false'; } catch { return true; } });
  const [callRecognitionLanguage, setCallRecognitionLanguage] = useState(() => { try { return window.localStorage.getItem('sylus-call-language') || 'en-IN'; } catch { return 'en-IN'; } });
  const callSessionIdRef = useRef(null);
  const callStartedAtRef = useRef(null);
  const messageSendingRef = useRef(false);
  const [callHistory, setCallHistory] = useState([]);
  const [expandedCallId, setExpandedCallId] = useState(null);
  const [callTranscriptDetails, setCallTranscriptDetails] = useState({});
  const [visualLibrary, setVisualLibrary] = useState([]);
  const [visualCategoryDraft, setVisualCategoryDraft] = useState('other');
  const [visualNameDraft, setVisualNameDraft] = useState('');
  const [visualNotesDraft, setVisualNotesDraft] = useState('');
  const [visualNoteDrafts, setVisualNoteDrafts] = useState({});
  const [visualBusy, setVisualBusy] = useState(false);
  const [visionBusy, setVisionBusy] = useState(false);
  const [visualUploadStatus, setVisualUploadStatus] = useState({});
  const callFinalAlternativesRef = useRef([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState([]);
  const callActiveRef = useRef(false);
  const callProcessingRef = useRef(false);
  const callRecognitionRef = useRef(null);
  const callMicPausedRef = useRef(false);
  const callFinalTranscriptRef = useRef('');
  const callInterimTranscriptRef = useRef('');
  const callSilenceTimerRef = useRef(null);
  const callRestartTimerRef = useRef(null);

  useEffect(() => {
    const unlockAudio = () => {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      try {
        let context = alertAudioContextRef.current;
        if (!context || context.state === 'closed') {
          context = new AudioContextClass();
          alertAudioContextRef.current = context;
        }
        if (context.state === 'suspended') context.resume().catch(() => {});
      } catch (error) { console.warn('SYLUS audio unlock failed:', error); }
    };
    document.addEventListener('pointerdown', unlockAudio, true);
    document.addEventListener('keydown', unlockAudio, true);
    return () => {
      document.removeEventListener('pointerdown', unlockAudio, true);
      document.removeEventListener('keydown', unlockAudio, true);
    };
  }, []);

  useEffect(() => {
    if (incomingCall && callReady && !callActive) startCallRingtone();
    else stopCallRingtone();
    return () => stopCallRingtone();
  }, [incomingCall, callReady, callActive, alertSoundsEnabled, alertVolume]);

  useEffect(() => {
    function openCallInvitation(url) {
      if (url.searchParams.get('incoming-call') !== '1' || callLifetimeRef.current) return;
      const timestamp = Number(url.searchParams.get('at'));
      const missed = timestamp > 0 && Date.now() - timestamp * 1000 > 60_000;
      setCallError('');
      setCallStatus(missed ? 'Missed call from Sylus' : '');
      setIncomingCall(!missed);
      setCallOpen(true);
    }
    const url = new URL(window.location.href);
    if (url.searchParams.get('incoming-call') === '1') {
      openCallInvitation(url);
      url.searchParams.delete('incoming-call');
      url.searchParams.delete('at');
      window.history.replaceState({}, document.title, url);
    }
    const onNotification = event => {
      if (event.data?.type !== 'sylus-incoming-call' || typeof event.data.url !== 'string') return;
      const target = new URL(event.data.url, window.location.origin);
      if (target.origin === window.location.origin) openCallInvitation(target);
    };
    navigator.serviceWorker?.addEventListener('message', onNotification);
    return () => navigator.serviceWorker?.removeEventListener('message', onNotification);
  }, []);

  useEffect(() => {
    if (!incomingCall || !callReady) return;
    const timer = window.setTimeout(() => {
      setIncomingCall(false);
      setCallStatus('Missed call from Sylus');
    }, 45_000);
    return () => window.clearTimeout(timer);
  }, [incomingCall, callReady]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/stickers/manifest.json`).then(response => response.ok ? response.json() : []).then(items => {
      if (!cancelled && Array.isArray(items) && items.length) setStickerOptions(items);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (active === 'chat' && messageListRef.current) {
      messageListRef.current.scrollTo({ top: messageListRef.current.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, sending, active]);

  const headers = useMemo(() => ({ 'Content-Type': 'application/json' }), []);

  async function updateAvatar(kind, file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { setNotice('Please choose an image file.'); return; }
    if (file.size > 12 * 1024 * 1024) { setNotice('Choose an image smaller than 12 MB.'); return; }
    try {
      const bitmap = await createImageBitmap(file);
      const side = 512;
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close?.();
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      const key = kind === 'sylus' ? 'sylus-avatar' : 'umi-avatar';
      try { window.localStorage.setItem(key, dataUrl); }
      catch { throw new Error('This image is too large for local browser storage. Try a smaller image.'); }
      if (kind === 'sylus') setSylusAvatar(dataUrl); else setUmiAvatar(dataUrl);
      setNotice(kind === 'sylus' ? "Sylus's avatar updated on this device." : 'Your avatar updated on this device.');
    } catch (error) {
      setNotice(error.message || 'Could not process that image. Try another one.');
    }
  }

  function resetAvatar(kind) {
    const key = kind === 'sylus' ? 'sylus-avatar' : 'umi-avatar';
    try { window.localStorage.removeItem(key); } catch {}
    if (kind === 'sylus') setSylusAvatar(''); else setUmiAvatar('');
    setNotice(kind === 'sylus' ? "Sylus's default avatar restored." : 'Your default avatar restored.');
  }


  useEffect(() => {
    if (!connected) { setPrivateStickers([]); return; }
    let cancelled = false;
    fetch(`${apiUrl.replace(/\/$/, '')}/v1/stickers`, { credentials: 'include' }).then(r => r.ok ? r.json() : []).then(items => { if (!cancelled && Array.isArray(items)) setPrivateStickers(items); }).catch(() => {});
    return () => { cancelled = true; };
  }, [connected, apiUrl]);

  function refreshPrivateStickers() {
    if (!connected) return;
    fetch(`${apiUrl.replace(/\/$/, '')}/v1/stickers`, { credentials: 'include' }).then(r => r.ok ? r.json() : []).then(items => { if (Array.isArray(items)) setPrivateStickers(items); }).catch(() => {});
  }

  async function deletePrivateSticker(sticker) {
    if (!sticker?.custom || !window.confirm(`Delete "${sticker.label}" from your sticker collection? This cannot be undone.`)) return;
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/stickers/${sticker.id}`, { method: 'DELETE', credentials: 'include' });
      if (!response.ok) throw new Error('Could not delete this sticker.');
      setPrivateStickers(current => current.filter(item => item.id !== sticker.id));
      setNotice(`"${sticker.label}" was deleted from your sticker collection.`);
    } catch (error) { setNotice(error.message || 'Could not delete this sticker.'); }
  }

  async function toggleStickerFavorite(sticker) {
    if (sticker.custom) {
      try {
        const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/stickers/${sticker.id}`, { method: 'PATCH', headers, credentials: 'include', body: JSON.stringify({ is_favorite: !sticker.is_favorite }) });
        if (!response.ok) throw new Error('Could not update this sticker.');
        refreshPrivateStickers();
      } catch (error) { setNotice(error.message || 'Could not update favorite.'); }
      return;
    }
    setFavoriteStickerIds(current => {
      const next = current.includes(sticker.id) ? current.filter(id => id !== sticker.id) : [...current, sticker.id];
      try { window.localStorage.setItem('sylus-favorite-stickers', JSON.stringify(next)); } catch {}
      return next;
    });
  }

  function addStickerToDraft(sticker) {
    draft.set(current => `${current ? current + ' ' : ''}〔sticker:${sticker.id}〕 `);
    setStickerPickerOpen(false);
  }

  function renderMessageText(value) {
    // Private action directives are backend control data, never user-facing chat.
    // Strip them defensively from historical messages as well as new replies.
    const safeText = String(value || '')
      .replace(/\[\[SYLUS_IMAGE:[\s\S]*?\]\]/gi, '')
      .replace(/\[\[SYLUS_LINK:[\s\S]*?\]\]/gi, '')
      .trim();
    const parts = safeText.split(/(〔sticker:[a-z0-9-]+〕|\{sticker:[a-z0-9-]+\})/g);
    const legacy = { teacup: 'sleepy', rosebud: 'heart-hug', tarot: 'thinking', wink: 'mischief', raven: 'waiting', feather: 'wave', rose: 'heart-hug', laugh: 'laugh', smirk: 'sneaky' };
    const renderInline = (text, keyPrefix) => {
      const tokens = String(text).split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g);
      return tokens.map((token, index) => {
        if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
          return <strong key={keyPrefix + index}>{token.slice(2, -2)}</strong>;
        }
        if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
          return <em key={keyPrefix + index}>{token.slice(1, -1)}</em>;
        }
        return <React.Fragment key={keyPrefix + index}>{token}</React.Fragment>;
      });
    };
    const linkify = (text, keyPrefix) => {
      const chunks = String(text).split(/(\[[^\]]+\]\(https:\/\/[^)\s]+\)|https:\/\/[^\s<]+)/g);
      return chunks.map((chunk, index) => {
        const markdown = chunk.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/);
        if (markdown) return <a key={keyPrefix + index} className="chat-inline-link" href={markdown[2]} target="_blank" rel="noopener noreferrer">{markdown[1]}</a>;
        if (chunk.startsWith('https://')) {
          const url = chunk.replace(/[),.!?]+$/, '');
          return <a key={keyPrefix + index} className="chat-inline-link" href={url} target="_blank" rel="noopener noreferrer">{url}</a>;
        }
        return <React.Fragment key={keyPrefix + index}>{renderInline(chunk, keyPrefix + index + '-') }</React.Fragment>;
      });
    };
    return parts.map((part, index) => {
      const match = part.match(/^(?:〔sticker:([a-z0-9-]+)〕|\{sticker:([a-z0-9-]+)\})$/);
      if (!match) return <React.Fragment key={index}>{linkify(part, 'text-' + index)}</React.Fragment>;
      const sticker = stickerById[match[1] || legacy[match[2]] || match[2]];
      if (!sticker) return <React.Fragment key={index}>{part}</React.Fragment>;
      return <span className="message-sticker" key={index} role="img" aria-label={sticker.label}>
        <img className="sticker-art" src={sticker.src} alt={sticker.label} loading="lazy" />
        <span className="sticker-caption">{sticker.label}</span>
      </span>;
    });
  }

  function renderWebAttachments(items) {
    if (!Array.isArray(items) || !items.length) return null;
    const safe = items.filter(item => item && typeof item.url === 'string' && item.url.startsWith('https://'));
    if (!safe.length) return null;
    return <div className="web-result-grid" aria-label="Things Sylus found online">
      {safe.map((item, index) => item.type === 'image' ? (
        <article className="web-image-card" key={item.url + index}>
          <a href={item.source_url || item.url} target="_blank" rel="noopener noreferrer" className="web-image-open">
            <img src={item.url} alt={item.title || 'Image found online'} loading="lazy" referrerPolicy="no-referrer"
              onError={event => { event.currentTarget.style.display = 'none'; }} />
          </a>
          <div className="web-result-caption"><strong>{item.title || 'Image'}</strong>{item.source && <span>{item.source}</span>}</div>
        </article>
      ) : (
        <a className="web-link-card" href={item.url} target="_blank" rel="noopener noreferrer" key={item.url + index}>
          <span className="web-link-kind">{item.type === 'video' ? '▶ VIDEO' : item.type === 'music' ? '♫ MUSIC' : '↗ WEB'}</span>
          <strong>{item.title || 'Open result'}</strong>
          {item.description && <span className="web-link-description">{item.description}</span>}
          <span className="web-link-source">{item.source || new URL(item.url).hostname}</span>
        </a>
      ))}
    </div>;
  }

  useEffect(() => {
    const messagesOn = Boolean(proactiveSettings?.messages_enabled);
    const callsOn = Boolean(callSettings?.calls_enabled && callReady);
    if (!connected || (!messagesOn && !callsOn)) return undefined;
    let stopped = false;
    const poll = async () => {
      if (document.hidden || callLifetimeRef.current) return;
      try {
        if (messagesOn) {
          const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/proactive/poll`, { method: 'POST', headers, credentials: 'include' });
          if (response.ok) {
            const result = await response.json();
            if (!stopped && result.sent && result.messages?.length) {
              setMessages(current => {
                const known = new Set(current.map(message => message.id));
                return [...current, ...result.messages.filter(message => !known.has(message.id))];
              });
              playAlertTone('message');
              setNotice('Sylus sent you a message.');
            }
          }
        }
        if (callsOn) {
          const callResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/proactive/call-poll`, { method: 'POST', headers, credentials: 'include' });
          if (callResponse.ok) {
            const callResult = await callResponse.json();
            if (!stopped && !callLifetimeRef.current && callResult.sent) {
              setCallError('');
              setCallStatus('');
              setIncomingCall(true);
              setCallOpen(true);
              setNotice('Sylus is calling.');
            }
          }
        }
      } catch { /* A missed poll is harmless; the next interval retries. */ }
    };
    poll();
    const interval = window.setInterval(poll, 60000);
    return () => { stopped = true; window.clearInterval(interval); };
  }, [connected, proactiveSettings?.messages_enabled, callSettings?.calls_enabled, callReady, apiUrl, headers]);

  function stopCallRingtone() {
    const state = callRingtoneRef.current;
    state.token += 1;
    if (state.source) { try { state.source.stop(); } catch {} }
    state.source = null;
  }

  async function startCallRingtone() {
    stopCallRingtone();
    if (!alertSoundsEnabled || alertVolume <= 0) return;
    const token = callRingtoneRef.current.token;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      let context = alertAudioContextRef.current;
      if (!context || context.state === 'closed') {
        context = new AudioContextClass();
        alertAudioContextRef.current = context;
      }
      if (context.state === 'suspended') await context.resume();
      if (context.state !== 'running') return;
      let buffer = null;
      const custom = await getStoredRingtone('call');
      if (custom?.blob) {
        try { buffer = await context.decodeAudioData(await custom.blob.arrayBuffer()); }
        catch (error) { console.warn('Selected call ringtone could not be decoded; using the Sylus fallback tone.', error); }
      }
      if (!buffer) {
        const duration = 3.2;
        buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
        const samples = buffer.getChannelData(0);
        const notes = [{ f: 196, start: 0, length: .28 }, { f: 261.63, start: .34, length: .28 }, { f: 329.63, start: .72, length: .42 }, { f: 261.63, start: 1.32, length: .28 }, { f: 196, start: 1.66, length: .28 }, { f: 261.63, start: 2.04, length: .42 }];
        for (let i = 0; i < samples.length; i += 1) {
          const t = i / context.sampleRate;
          let sample = 0;
          for (const note of notes) {
            const local = t - note.start;
            if (local >= 0 && local < note.length) {
              const envelope = Math.min(1, local / .025, (note.length - local) / .045);
              sample += Math.sin(2 * Math.PI * note.f * local) * Math.max(0, envelope) * .28;
            }
          }
          samples[i] = sample;
        }
      }
      if (token !== callRingtoneRef.current.token || !incomingCall || callActiveRef.current) return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.loop = true;
      gain.gain.value = Math.max(0, Math.min(1, alertVolume));
      source.connect(gain);
      gain.connect(context.destination);
      callRingtoneRef.current.source = source;
      source.start(0);
    } catch (error) { console.warn('SYLUS incoming-call ringtone could not start:', error); }
  }

  async function playAlertTone(kind) {
    if (!alertSoundsEnabled || alertVolume <= 0) return;
    try {
      const custom = await getStoredRingtone(kind);
      if (custom?.blob) {
        const url = URL.createObjectURL(custom.blob);
        const audio = new Audio(url);
        audio.volume = Math.max(0, Math.min(1, alertVolume));
        audio.onended = () => URL.revokeObjectURL(url);
        audio.onerror = () => URL.revokeObjectURL(url);
        await audio.play();
        return;
      }
    } catch (error) { console.warn('Custom ringtone unavailable; using built-in tone:', error); }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = alertAudioContextRef.current || (alertAudioContextRef.current = new AudioContextClass());
      if (ctx.state === 'suspended') await ctx.resume();
      const now = ctx.currentTime;
      const master = ctx.createGain();
      master.gain.value = Math.max(0, Math.min(1, alertVolume)) * 0.22;
      master.connect(ctx.destination);
      const notes = kind === 'call'
        ? [{f:196,t:0,d:.28},{f:261.63,t:.34,d:.28},{f:329.63,t:.72,d:.42},{f:261.63,t:1.32,d:.28},{f:196,t:1.66,d:.28},{f:261.63,t:2.04,d:.42}]
        : [{f:659.25,t:0,d:.13},{f:783.99,t:.15,d:.18},{f:987.77,t:.38,d:.28}];
      notes.forEach(({f,t,d}) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        osc.type = kind === 'call' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, now + t);
        filter.type = 'lowpass';
        filter.frequency.value = kind === 'call' ? 1200 : 2200;
        gain.gain.setValueAtTime(0.0001, now + t);
        gain.gain.exponentialRampToValueAtTime(0.8, now + t + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + t + d);
        osc.connect(filter); filter.connect(gain); gain.connect(master);
        osc.start(now + t); osc.stop(now + t + d + 0.03);
      });
      master.gain.setValueAtTime(Math.max(0, Math.min(1, alertVolume)) * 0.22, now);
      master.gain.setValueAtTime(0.0001, now + (kind === 'call' ? 2.7 : 0.75));
    } catch (error) { console.warn('SYLUS alert sound unavailable:', error); }
  }
  async function refreshVisualLibrary() {
    try { const r = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/visual-memory`, { headers, credentials: 'include' }); if (r.ok) setVisualLibrary(await r.json()); } catch {}
  }
  async function refreshCallHistory() {
    try { const r = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/calls`, { headers, credentials: 'include' }); if (r.ok) setCallHistory(await r.json()); } catch {}
  }
  async function loadCallTranscript(id) {
    if (expandedCallId === id) { setExpandedCallId(null); return; }
    try {
      const r = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/calls/${id}/transcript`, { headers, credentials: 'include' });
      if (!r.ok) throw new Error('Could not load this call transcript.');
      const detail = await r.json();
      setCallTranscriptDetails(v => ({...v,[id]:detail}));
      setExpandedCallId(id);
    } catch (error) { setNotice(error.message); }
  }
  async function createVisualIdentity(event) {
    event?.preventDefault?.(); if (!visualNameDraft.trim()) return; setVisualBusy(true);
    try {
      const r=await fetch(`${apiUrl.replace(/\/$/, '')}/v1/visual-memory/identities`,{method:'POST',headers,credentials:'include',body:JSON.stringify({display_name:visualNameDraft.trim(),category:visualCategoryDraft,notes:visualNotesDraft})});
      if(!r.ok) throw new Error('Could not create that reference collection.');
      setVisualNameDraft('');setVisualNotesDraft('');await refreshVisualLibrary();setNotice('Visual reference collection created.');
    } catch(error){setNotice(error.message);} finally{setVisualBusy(false);}
  }
  async function uploadVisualReference(identityId,file) {
    if (!file || !identityId) return;
    setVisualBusy(true);
    setVisualUploadStatus(current => ({ ...current, [identityId]: 'Checking image format…' }));
    setNotice('Preparing reference image…');
    try {
      const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());let type='';
      if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)type='image/jpeg';
      else if([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))type='image/png';
      else if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')type='image/webp';
      else if(String.fromCharCode(...bytes.slice(0,6)).startsWith('GIF8'))type='image/gif';
      else if(String.fromCharCode(...bytes.slice(4,12)).includes('ftypavif'))type='image/avif';
      else if(/ftyp(heic|heix|hevc|hevx|mif1|msf1)/.test(String.fromCharCode(...bytes.slice(4,16))))type='image/heic';
      if(!type)type=file.type;if(!type.startsWith('image/'))throw new Error('This file does not appear to be an image. Choose a photo or image file.');
      let uploadFile=file;
      if(!['image/jpeg','image/png','image/webp'].includes(type)){
        setVisualUploadStatus(current=>({...current,[identityId]:'Converting image for reliable storage…'}));
        try{const bitmap=await createImageBitmap(file);const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const context=canvas.getContext('2d');if(!context)throw new Error('Image conversion is unavailable.');context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();const blob=await new Promise((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(new Error('Could not convert this image.')),'image/jpeg',0.9));uploadFile=new File([blob],(file.name||'reference').replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});type='image/jpeg';}
        catch(error){if(!['image/gif','image/avif','image/heic'].includes(type))throw new Error('This image format cannot be decoded by this browser. Please convert it to JPG or PNG.');uploadFile=new File([file],file.name||'reference-image',{type});}
      }else{const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[type];uploadFile=new File([file],(file.name||'reference').replace(/\.[^.]+$/,'')+'.'+ext,{type});}
      if(uploadFile.size>8*1024*1024)throw new Error('This image is larger than 8 MB. Choose a smaller photo.');
      setVisualUploadStatus(current=>({...current,[identityId]:'Uploading and saving…'}));const form=new FormData();form.append('file',uploadFile,uploadFile.name);
      const response=await fetch(`${apiUrl.replace(/\/$/,'')}/v1/visual-memory/identities/${identityId}/images`,{method:'POST',credentials:'include',body:form});
      if(!response.ok){const failure=await response.json().catch(()=>({}));throw new Error(failure.detail||`Reference upload failed (HTTP ${response.status}).`);}
      await refreshVisualLibrary();setVisualUploadStatus(current=>({...current,[identityId]:'Photo saved privately.'}));setNotice('Reference photo saved privately.');
    }catch(error){setVisualUploadStatus(current=>({...current,[identityId]:error.message||'Upload failed. Please try again.'}));setNotice(error.message||'Reference upload failed. Please try again.');}finally{setVisualBusy(false);}
  }
  async function saveVisualIdentityNotes(id, notes) {
    try {
      const r=await fetch(`${apiUrl.replace(/\/$/, '')}/v1/visual-memory/identities/${id}`,{method:'PATCH',headers,credentials:'include',body:JSON.stringify({notes})});
      if(!r.ok) throw new Error('Could not save appearance notes.');
      await refreshVisualLibrary(); setNotice('Visual notes saved.');
    } catch(error) { setNotice(error.message); }
  }
  async function deleteVisualImage(id) {
    if(!window.confirm('Delete this reference image permanently?'))return;
    try{const r=await fetch(`${apiUrl.replace(/\/$/, '')}/v1/visual-memory/images/${id}`,{method:'DELETE',headers,credentials:'include'});if(!r.ok)throw new Error('Could not delete the reference image.');await refreshVisualLibrary();}
    catch(error){setNotice(error.message);}
  }
  function toggleMessageSelection(id){setSelectedMessageIds(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id]);}
  async function copySelectedMessages(){
    const chosen=messages.filter(m=>selectedMessageIds.includes(m.id));
    const value=chosen.map(m=>[`[${m.role==='user'?'YOU':'SYLUS'} · ${new Date(m.created_at).toLocaleString()}]`,m.text||'',m.media_url?'[Image attached]':''].filter(Boolean).join('\n')).join('\n\n');
    if(!value)return;
    try{await navigator.clipboard.writeText(value);setNotice(`Copied ${chosen.length} selected messages.`);setSelectionMode(false);setSelectedMessageIds([]);}
    catch{setNotice('Clipboard access was blocked by the browser.');}
  }

  async function connect(login = true) {
    if (!apiUrl.trim()) { setNotice('Add your private API address first.'); return; }
    setChecking(true);
    try {
      if (login && ownerPassword.trim()) {
        const loginResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/session`, { method: 'POST', headers, credentials: 'include', body: JSON.stringify({ password: ownerPassword }) });
        if (!loginResponse.ok) { const failure = await loginResponse.json().catch(() => ({})); throw new Error(failure.detail || 'Owner sign-in failed.'); }
      }
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/time-context`, { headers, credentials: 'include' });
      if (!response.ok) throw new Error(response.status === 401 ? 'Sign in with your owner password in Settings.' : `Server responded ${response.status}.`);
      const time = await response.json();
      const historyResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/messages`, { headers, credentials: 'include' });
      if (!historyResponse.ok) throw new Error('Could not load private conversation history.');
      const history = await historyResponse.json();
      setMessages(history.filter(m => m.role !== 'system').map(message => message.role === 'assistant' ? { ...message, text: cleanAssistantText(message.text) } : message));
      setTimeContext(time);
      setChatReady(Boolean(time.chat_ready));
      setConnected(true);
      setOwnerPassword('');
      setNotice('Private owner session verified');
      const memoryResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/memories`, { headers, credentials: 'include' });
      if (memoryResponse.ok) setMemories(await memoryResponse.json());
      const bondResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/bond`, { headers, credentials: 'include' });
      if (bondResponse.ok) setBond(await bondResponse.json());
      const callsResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/calls/settings`, { headers, credentials: 'include' });
      if (callsResponse.ok) setCallSettings(await callsResponse.json());
      await refreshVisualLibrary();
      await refreshCallHistory();
      const proactiveResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/proactive/settings`, { headers, credentials: 'include' });
      if (proactiveResponse.ok) setProactiveSettings(await proactiveResponse.json());
      const callResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/calls/settings`, { headers, credentials: 'include' });
      if (callResponse.ok) setCallSettings(await callResponse.json());
      const pushResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/push/status`, { headers, credentials: 'include' });
      if (pushResponse.ok) {
        const pushInfo = await pushResponse.json();
        let deviceSubscribed = false;
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          const registration = await navigator.serviceWorker.ready;
          deviceSubscribed = Boolean(await registration.pushManager.getSubscription());
        }
        setPushStatus({ ...pushInfo, subscribed: deviceSubscribed });
        // Keep push enabled by default on devices that have already granted browser permission.
        // Browsers do not allow silently prompting for permission; first-time users must enable it once.
        if (!deviceSubscribed && 'Notification' in window && Notification.permission === 'granted') {
          await enablePushNotifications();
        }
      }
    } catch (error) {
      setConnected(false);
      setChatReady(false);
      setNotice(error.message || 'Could not connect. Check the server and try again.');
    } finally { setChecking(false); }
  }

  function handleDraftChange(value) {
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    const activelyTyping = Boolean(value.trim());
    if (ownerTypingRef.current !== activelyTyping) {
      ownerTypingRef.current = activelyTyping;
      if (messageQueue.current.length) setOwnerTyping(activelyTyping);
    }
    if (activelyTyping) {
      typingTimer.current = window.setTimeout(() => {
        ownerTypingRef.current = false;
        setOwnerTyping(false);
        if (messageQueue.current.length && !sending) {
          if (queueTimer.current) window.clearTimeout(queueTimer.current);
          queueTimer.current = window.setTimeout(() => flushMessageQueue(), 450);
        }
      }, 2200);
    }
  }

  async function refreshConversationContext(signal) {
    const base = apiUrl.replace(/\/$/, '');
    await Promise.allSettled([
      ['/v1/memories', setMemories],
      ['/v1/bond', setBond],
      ['/v1/calls/settings', setCallSettings],
      ['/v1/proactive/settings', setProactiveSettings],
    ].map(async ([path, update]) => {
      const response = await fetch(base + path, { headers, credentials: 'include', signal });
      if (!response.ok) return;
      const value = await response.json();
      if (!signal?.aborted) update(value);
    }));
  }

  async function flushMessageQueue() {
    if (queueTimer.current) window.clearTimeout(queueTimer.current);
    queueTimer.current = null;
    if (messageSendingRef.current || !messageQueue.current.length) return;
    if (ownerTypingRef.current) {
      queueTimer.current = window.setTimeout(() => flushMessageQueue(), 700);
      return;
    }
    const batch = messageQueue.current.splice(0);
    messageSendingRef.current = true;
    setSending(true);
    setReplyStatus('thinking');
    setReplyError('');
    setComposerNotice('');
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/chat`, {
        method: 'POST', headers, credentials: 'include',
        body: JSON.stringify({ texts: batch.map(item => item.text) })
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(failure.detail || `Sylus could not receive the messages (HTTP ${response.status}).`);
      }
      const turn = await response.json();
      const savedUsers = turn.user_messages?.length ? turn.user_messages : (turn.user_message ? [turn.user_message] : []);
      const sylusBubbles = (turn.assistant_messages?.length ? turn.assistant_messages : (turn.assistant_message ? [turn.assistant_message] : [])).map(message => ({ ...message, text: cleanAssistantText(message.text) })).filter(message => message.text);
      const pendingIds = new Set(batch.map(item => item.id));
      setMessages(current => {
        const firstPending = current.findIndex(message => pendingIds.has(message.id));
        const remaining = current.filter(message => !pendingIds.has(message.id));
        const insertion = firstPending < 0 ? remaining.length : Math.min(firstPending, remaining.length);
        remaining.splice(insertion, 0, ...savedUsers, ...sylusBubbles);
        return remaining;
      });
      setNotice('Private conversation saved');
      if (sylusBubbles.length) setReplyStatus('');
      else setReplyStatus('silent');
      if (callReady && !callLifetimeRef.current && batch.some(item => /^(?:(?:hey[, ]+)?sylus[, ]+)?(?:(?:can|could|would) you\s+|please\s+)?(?:call me|ring me|phone me|give me a call)(?:\s+(?:now|please))?[.!?]*$/i.test(item.text.trim()))) {
        setCallError('');
        setCallStatus('');
        setIncomingCall(true);
        setCallOpen(true);
      }
      void refreshConversationContext();
    } catch (error) {
      const message = error.message || 'The message could not reach Sylus. Please try again.';
      setReplyStatus('error');
      setReplyError(message);
      setComposerNotice(message);
      const pendingIds = new Set(batch.map(item => item.id));
      setMessages(current => current.filter(item => !pendingIds.has(item.id)));
      draft.set(current => current ? current : batch.map(item => item.text).join('\n'));
    } finally {
      messageSendingRef.current = false;
      setSending(false);
      if (messageQueue.current.length) {
        setReplyStatus('waiting');
        queueTimer.current = window.setTimeout(() => flushMessageQueue(), 950);
      }
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    const text = draft.get().trim();
    if (!text || !connected || !chatReady) return;
    draft.set('');
    if (typingTimer.current) window.clearTimeout(typingTimer.current);
    ownerTypingRef.current = false;
    setOwnerTyping(false);
    setComposerNotice('');
    setReplyError('');
    setReplyStatus('waiting');
    // A call request remains an ordinary chat turn first. Sylus replies, then the app presents an incoming-call invitation that Umi explicitly accepts.
    const pendingId = `pending-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
    const optimisticMessage = { id: pendingId, role: 'user', text, created_at: new Date().toISOString() };
    messageQueue.current.push({ id: pendingId, text });
    setMessages(current => [...current, optimisticMessage]);
    if (queueTimer.current) window.clearTimeout(queueTimer.current);
    queueTimer.current = window.setTimeout(() => flushMessageQueue(), 950);
  }

  function decodeBase64Url(value) {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
    return Uint8Array.from(window.atob(padded), character => character.charCodeAt(0));
  }

  async function enablePushNotifications() {
    if (pushBusy) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setNotice('This browser does not support web push notifications.');
      return;
    }
    setPushBusy(true);
    try {
      const keyResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/push/public-key`, { headers, credentials: 'include' });
      if (!keyResponse.ok) { const failure = await keyResponse.json().catch(() => ({})); throw new Error(failure.detail || 'Push notifications are not configured on the server yet.'); }
      const { public_key } = await keyResponse.json();
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Notification permission was not granted.');
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeBase64Url(public_key) });
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/push/subscribe`, {
        method: 'POST', headers, credentials: 'include', body: JSON.stringify(subscription.toJSON())
      });
      if (!response.ok) throw new Error('The browser subscription could not be saved securely.');
      setPushStatus(current => ({ ...(current || {}), configured: true, subscribed: true, subscription_count: 1 }));
      setNotice('Push notifications enabled on this device.');
    } catch (error) { setNotice(error.message || 'Could not enable push notifications.'); }
    finally { setPushBusy(false); }
  }

  async function testPushNotification() {
    if (!connected || pushBusy) return;
    setPushBusy(true);
    setNotice('Sending a test notification…');
    try {
      if ('Notification' in window && Notification.permission !== 'granted') {
        throw new Error(`Android notification permission is ${Notification.permission}. Allow notifications for Sylus in Android app settings.`);
      }
      const response = await fetch(apiUrl.replace(/\/$/, '') + '/v1/push/test', { method: 'POST', headers, credentials: 'include' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || `Push test failed (HTTP ${response.status}).`);
      setNotice(`Push provider accepted the test (${result.accepted || 0}/${result.subscription_count || 0}). Check Android notifications.`);
    } catch (error) { setNotice(error.message || 'Push test failed.'); }
    finally { setPushBusy(false); }
  }

  async function disablePushNotifications() {
    if (!connected || pushBusy) return;
    setPushBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch(`${apiUrl.replace(/\/$/, '')}/v1/push/subscribe`, {
          method: 'DELETE', headers, credentials: 'include', body: JSON.stringify({ endpoint: subscription.endpoint })
        });
        await subscription.unsubscribe();
      }
      setPushStatus(current => ({ ...(current || {}), subscribed: false, subscription_count: 0 }));
      setNotice('Push notifications disabled on this device.');
    } catch (error) { setNotice(error.message || 'Could not disable push notifications.'); }
    finally { setPushBusy(false); }
  }

  async function toggleCallInitiation() {
    if (!connected || !callSettings) return;
    const enabled = !callSettings.calls_enabled;
    try {
      const response = await fetch(apiUrl.replace(/\/$/, '') + '/v1/calls/settings', {
        method: 'PATCH', headers, credentials: 'include',
        body: JSON.stringify({ calls_enabled: enabled })
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(failure.detail || 'Could not update call permissions.');
      }
      setCallSettings(await response.json());
      setNotice(enabled ? 'Sylus may send an incoming call invitation when the timing is right.' : 'Sylus will not initiate call invitations.');
    } catch (error) { setNotice(error.message || 'Could not update call permissions.'); }
  }

  async function toggleProactiveMessages() {
    if (!connected || !proactiveSettings) return;
    const enabled = !proactiveSettings.messages_enabled;
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/proactive/settings`, {
        method: 'PATCH', headers, credentials: 'include',
        body: JSON.stringify({ messages_enabled: enabled })
      });
      if (!response.ok) throw new Error('Could not update proactive messaging.');
      setProactiveSettings(await response.json());
      setNotice(enabled ? 'Sylus may now text first when the timing is right.' : 'Proactive messages paused.');
    } catch (error) { setNotice(error.message); }
  }

  async function updateProactiveTiming(patch) {
    if (!connected || !proactiveSettings) return;
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/proactive/settings`, {
        method: 'PATCH', headers, credentials: 'include', body: JSON.stringify(patch)
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(failure.detail || 'Could not update proactive text timing.');
      }
      setProactiveSettings(await response.json());
      setNotice('Proactive text settings saved.');
    } catch (error) { setNotice(error.message); }
  }

  async function acceptVisionLicense() {
    if (!connected || visionBusy) return;
    if (!window.confirm('This enables Cloudflare-hosted Llama Vision. You must accept Meta’s Llama 3.2 Community License and Acceptable Use Policy. Open the license link in Settings and review it before continuing.')) return;
    setVisionBusy(true);
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/vision/accept-license`, { method: 'POST', headers, credentials: 'include' });
      if (!response.ok) { const failure = await response.json().catch(() => ({})); throw new Error(failure.detail || 'Could not enable image understanding.'); }
      setTimeContext(current => ({ ...(current || {}), vision_ready: true }));
      setNotice('Image understanding enabled');
    } catch (error) { setNotice(error.message); }
    finally { setVisionBusy(false); }
  }

  async function discussImage(message) {
    if (!message?.media_url || visionBusy) return;
    const assetId = message.media_url.split('/').pop();
    setVisionBusy(true);
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/media/${assetId}/discuss`, { method: 'POST', headers, credentials: 'include' });
      if (!response.ok) { const failure = await response.json().catch(() => ({})); throw new Error(failure.detail || 'Sylus could not inspect this image.'); }
      const reply = await response.json();
      const replies = reply.assistant_messages?.length ? reply.assistant_messages : (reply.assistant_message ? [reply.assistant_message] : []);
      setMessages(current => [...current, ...replies]);
      setNotice(replies.length ? 'Sylus has reacted to the image.' : 'The image was saved, but Sylus had nothing to add.');
    } catch (error) { setNotice(error.message); }
    finally { setVisionBusy(false); }
  }

  async function playVoiceBuffer(messageId, buffer) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('This browser does not support audio playback.');
    let context = audioContextRef.current;
    if (!context || context.state === 'closed') {
      context = new AudioContextClass();
      audioContextRef.current = context;
    }
    if (context.state === 'suspended') await context.resume();
    if (audioSourceRef.current) {
      try { audioSourceRef.current.stop(); } catch {}
      audioSourceRef.current = null;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.onended = () => {
      if (audioSourceRef.current === source) {
        audioSourceRef.current = null;
        setPlayingAudioId(null);
      }
    };
    audioSourceRef.current = source;
    source.start(0);
    setPlayingAudioId(messageId);
  }

  async function readAloud(message) {
    if (!message || speakingMessageId || callLifetimeRef.current) return;
    if (audioBuffers[message.id]) {
      if (playingAudioId === message.id && audioSourceRef.current) {
        try { audioSourceRef.current.stop(); } catch {}
        audioSourceRef.current = null;
        setPlayingAudioId(null);
      } else {
        try { await playVoiceBuffer(message.id, audioBuffers[message.id]); }
        catch (error) { setNotice(error.message || 'Could not play this voice.'); }
      }
      return;
    }
    if (audioErrors[message.id]) {
      setAudioErrors(current => { const next = { ...current }; delete next[message.id]; return next; });
    }
    setSpeakingMessageId(message.id);
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error('This browser does not support audio playback. Please use Chrome.');
      let context = audioContextRef.current;
      if (!context || context.state === 'closed') {
        context = new AudioContextClass();
        audioContextRef.current = context;
      }
      // Resume immediately inside the tap handler so Android keeps the audio
      // context unlocked while the network request is in flight.
      if (context.state === 'suspended') await context.resume();
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/voice/speech`, { method: 'POST', headers, credentials: 'include', body: JSON.stringify({ text: message.text }) });
      if (!response.ok) { const failure = await response.json().catch(() => ({})); throw new Error(failure.detail || `Voice generation failed (${response.status}).`); }
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('audio/mpeg') && !contentType.startsWith('audio/mp3')) throw new Error(`Voice endpoint returned ${contentType || 'an unknown content type'}, not MP3 audio.`);
      const audioBytes = await response.arrayBuffer();
      const signature = new Uint8Array(audioBytes.slice(0, 3));
      const hasId3 = signature.length === 3 && signature[0] === 0x49 && signature[1] === 0x44 && signature[2] === 0x33;
      const frame = new Uint8Array(audioBytes.slice(0, 2));
      const hasMpegFrame = frame.length === 2 && frame[0] === 0xFF && (frame[1] & 0xE0) === 0xE0;
      if (audioBytes.byteLength < 256 || (!hasId3 && !hasMpegFrame)) throw new Error('The voice provider returned an invalid audio stream. Please retry.');
      let decoded;
      try {
        decoded = await context.decodeAudioData(audioBytes.slice(0));
      } catch (decodeError) {
        throw new Error(`The browser could not decode the voice audio (${decodeError?.name || 'decode error'}). I can switch voice engines if this persists.`);
      }
      if (callLifetimeRef.current) return;
      if (!decoded || !decoded.length) throw new Error('The generated voice contained no playable audio.');
      setAudioBuffers(current => ({ ...current, [message.id]: decoded }));
      await playVoiceBuffer(message.id, decoded);
      setNotice(`Sylus is speaking · ${Math.round(decoded.duration)} seconds.`);
    } catch (error) {
      const detail = error.message || 'Could not generate or play voice audio.';
      setAudioErrors(current => ({ ...current, [message.id]: detail }));
      setNotice(detail);
    } finally {
      setSpeakingMessageId(null);
    }
  }

  function stopCallRecognition() {
    window.clearTimeout(callRestartTimerRef.current);
    window.clearTimeout(callSilenceTimerRef.current);
    const recognition = callRecognitionRef.current;
    callRecognitionRef.current = null;
    try { recognition?.abort(); } catch {}
    setCallListening(false);
  }

  function clearCallCapture() {
    callFinalTranscriptRef.current = '';
    callInterimTranscriptRef.current = '';
    callFinalAlternativesRef.current = [];
  }

  function startCallRecognition() {
    if (!callActiveRef.current || callProcessingRef.current || callMicPausedRef.current || callRecognitionRef.current) return;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setCallStatus('Speech recognition is unavailable in this browser. You can type in the call.');
      setCallMicPaused(true);
      callMicPausedRef.current = true;
      return;
    }
    clearCallCapture();
    const recognition = new Recognition();
    callRecognitionRef.current = recognition;
    recognition.lang = callRecognitionLanguage;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = callCorrectionEnabled ? 3 : 1;
    const isCurrent = () => callRecognitionRef.current === recognition;
    recognition.onstart = () => {
      if (!isCurrent()) return;
      setCallListening(true);
      setCallStatus('Listening…');
    };
    recognition.onspeechstart = () => {
      if (isCurrent()) window.clearTimeout(callSilenceTimerRef.current);
    };
    recognition.onspeechend = () => {
      if (!isCurrent() || !callFinalTranscriptRef.current.trim()) return;
      window.clearTimeout(callSilenceTimerRef.current);
      callSilenceTimerRef.current = window.setTimeout(finishCallSpeaking, 400);
    };
    recognition.onresult = event => {
      if (!isCurrent()) return;
      const final = [];
      const interim = [];
      const alternatives = [];
      for (const result of Array.from(event.results)) {
        const best = result[0]?.transcript?.trim();
        if (!best) continue;
        (result.isFinal ? final : interim).push(best);
        // Alternatives are only comparable when they cover the entire utterance.
        if (result.isFinal && event.results.length === 1) {
          alternatives.push(...Array.from(result).slice(1).map(option => option.transcript.trim()));
        }
      }
      callFinalTranscriptRef.current = final.join(' ');
      callInterimTranscriptRef.current = interim.join(' ');
      callFinalAlternativesRef.current = alternatives;
      setCallTranscript([...final, ...interim].join(' '));
      window.clearTimeout(callSilenceTimerRef.current);
      if (final.length && !interim.length) {
        callSilenceTimerRef.current = window.setTimeout(finishCallSpeaking, 950);
      }
    };
    recognition.onerror = event => {
      if (!isCurrent() || event.error === 'no-speech') return;
      const denied = event.error === 'not-allowed' || event.error === 'service-not-allowed';
      pauseCallMicrophone();
      setCallStatus(denied
        ? 'Microphone access was blocked. Allow it in browser settings or type below.'
        : 'The microphone was interrupted. Resume it or type below.');
    };
    recognition.onend = () => {
      if (!isCurrent()) return;
      callRecognitionRef.current = null;
      setCallListening(false);
      window.clearTimeout(callSilenceTimerRef.current);
      if (callMicPausedRef.current) return;
      const phrase = callFinalTranscriptRef.current.trim();
      if (phrase) void sendCallUtterance(phrase, 'voice', callFinalAlternativesRef.current);
      else if (callInterimTranscriptRef.current) {
        pauseCallMicrophone();
        setCallStatus('I only caught part of that. Edit it below or resume the mic.');
      } else {
        callRestartTimerRef.current = window.setTimeout(startCallRecognition, 250);
      }
    };
    try { recognition.start(); }
    catch {
      pauseCallMicrophone();
      setCallStatus('The microphone could not start. Resume it or type below.');
    }
  }

  function finishCallSpeaking() {
    const recognition = callRecognitionRef.current;
    if (!recognition) return;
    window.clearTimeout(callSilenceTimerRef.current);
    setCallStatus('Finishing your sentence…');
    try { recognition.stop(); }
    catch { pauseCallMicrophone(); }
  }

  function pauseCallMicrophone() {
    callMicPausedRef.current = true;
    setCallMicPaused(true);
    stopCallRecognition();
  }

  function toggleCallMicrophone() {
    if (callMicPausedRef.current) {
      callMicPausedRef.current = false;
      setCallMicPaused(false);
      startCallRecognition();
    } else {
      pauseCallMicrophone();
      setCallStatus('Microphone muted');
    }
  }

  async function speakCallReply(text, signal, onPlaying) {
    const context = audioContextRef.current;
    if (!context || context.state === 'closed') throw new Error('Audio playback is unavailable.');
    const response = await fetch(apiUrl.replace(/\/$/, '') + '/v1/calls/speech', {
      method: 'POST', headers, credentials: 'include', signal,
      body: JSON.stringify({ text, realtime: true })
    });
    if (!response.ok) throw new Error('Voice playback failed.');
    const decoded = await context.decodeAudioData(await response.arrayBuffer());
    if (signal.aborted) return;
    if (context.state !== 'running' || !decoded.length) throw new Error('Voice playback is unavailable.');
    await new Promise((resolve, reject) => {
      const source = context.createBufferSource();
      source.buffer = decoded;
      source.connect(context.destination);
      const stop = () => { try { source.stop(); } catch {} };
      source.onended = () => {
        signal.removeEventListener('abort', stop);
        source.disconnect();
        if (audioSourceRef.current === source) {
          audioSourceRef.current = null;
          setPlayingAudioId(null);
        }
        resolve();
      };
      try {
        source.start();
        signal.addEventListener('abort', stop, { once: true });
        audioSourceRef.current = source;
        setPlayingAudioId('voice-call');
        onPlaying();
        setCallStatus('Sylus is speaking…');
      } catch (error) {
        source.disconnect();
        reject(error);
      }
    });
  }

  async function playCallResponse(text, signal) {
    setCallReply(text);
    setCallStatus('Preparing Sylus’s voice…');
    setCallVoicePending(true);
    const playback = new AbortController();
    const stop = () => playback.abort();
    callVoiceAbortRef.current = playback;
    signal.addEventListener('abort', stop, { once: true });
    const timer = window.setTimeout(() => playback.abort('timeout'), 12_000);
    try {
      await speakCallReply(text, playback.signal, () => window.clearTimeout(timer));
    } catch {
      if (!signal.aborted && (!playback.signal.aborted || playback.signal.reason === 'timeout')) {
        setCallError('Voice playback was unavailable. You can read Sylus’s reply here.');
      }
    } finally {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      if (callVoiceAbortRef.current === playback) {
        callVoiceAbortRef.current = null;
        setCallVoicePending(false);
      }
    }
  }

  async function sendCallUtterance(text, mode, alternatives = []) {
    const sessionId = callSessionIdRef.current;
    const signal = callLifetimeRef.current?.signal;
    if (!text.trim() || !sessionId || !signal || signal.aborted || callProcessingRef.current) return;
    callProcessingRef.current = true;
    setCallBusy(true);
    if (mode === 'text') pauseCallMicrophone();
    else stopCallRecognition();
    clearCallCapture();
    setCallTranscript('');
    setCallError('');
    setCallStatus('Sylus is thinking…');
    try {
      let spoken = text.trim();
      if (mode === 'voice' && callCorrectionEnabled) {
        spoken = spoken.replace(/\b(silas|sylas|sailas|sailus|syliss)\b/gi, 'Sylus');
        if (alternatives.length && spoken === text.trim()) {
          try {
            const correction = await fetch(apiUrl.replace(/\/$/, '') + '/v1/calls/correct-transcript', {
              method: 'POST', headers, credentials: 'include',
              signal: AbortSignal.any([signal, AbortSignal.timeout(650)]),
              body: JSON.stringify({ text: spoken, alternatives, session_id: sessionId })
            });
            if (correction.ok) spoken = (await correction.json()).text?.trim() || spoken;
          } catch {}
        }
      }
      if (signal.aborted) return;
      setCallLastUtterance(spoken);
      const response = await fetch(apiUrl.replace(/\/$/, '') + '/v1/calls/turn', {
        method: 'POST', headers, credentials: 'include', signal,
        body: JSON.stringify({ session_id: sessionId, text: spoken, input_mode: mode })
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(failure.detail || 'Sylus couldn’t receive that. Try again.');
      }
      const turn = await response.json();
      if (signal.aborted) return;
      const reply = (turn.assistant_messages || []).map(cleanAssistantText).filter(Boolean).join(' ');
      if (reply) await playCallResponse(reply, signal);
      if (!signal.aborted) void refreshConversationContext(signal);
    } catch (error) {
      if (!signal.aborted) {
        pauseCallMicrophone();
        setCallTranscript(text);
        setCallError(error.message || 'The conversation was interrupted.');
      }
    } finally {
      if (!signal.aborted) {
        setCallBusy(false);
        callProcessingRef.current = false;
        setCallStatus(callMicPausedRef.current ? 'Microphone muted' : 'Your turn');
        if (!callMicPausedRef.current) startCallRecognition();
      }
    }
  }

  async function finishCallRecord(sessionId, duration = 0) {
    const response = await fetch(apiUrl.replace(/\/$/, '') + `/v1/calls/${sessionId}/finish`, {
      method: 'POST', headers, credentials: 'include', keepalive: true,
      body: JSON.stringify({ duration_seconds: duration })
    });
    if (!response.ok) throw new Error('The call ended, but its record could not be saved.');
  }

  async function beginVoiceCall() {
    if (!callReady || callLifetimeRef.current) return;
    const lifetime = new AbortController();
    callLifetimeRef.current = lifetime;
    const { signal } = lifetime;
    const direction = incomingCall ? 'incoming' : 'outgoing';
    setCallError('');
    setIncomingCall(false);
    setCallOpen(true);
    setCallConnecting(true);
    setCallStatus('Connecting…');
    stopCallRingtone();
    autoReadQueueRef.current = [];
    if (audioSourceRef.current) {
      try { audioSourceRef.current.stop(); } catch {}
      audioSourceRef.current = null;
      setPlayingAudioId(null);
    }
    // Unlock audio directly in the Answer / Call button gesture.
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        if (!audioContextRef.current || audioContextRef.current.state === 'closed') audioContextRef.current = new AudioContextClass();
        audioContextRef.current.resume().catch(() => {});
      }
    } catch {}
    try {
      const response = await fetch(apiUrl.replace(/\/$/, '') + '/v1/calls/start', {
        method: 'POST', headers, credentials: 'include', body: JSON.stringify({ direction })
      });
      if (!response.ok) throw new Error('Could not connect the call. Try again.');
      const session = await response.json();
      if (signal.aborted) {
        await finishCallRecord(session.id);
        return;
      }
      callSessionIdRef.current = session.id;
      const started = Date.now();
      callStartedAtRef.current = started;
      setCallStartedAt(started);
      callActiveRef.current = true;
      callMicPausedRef.current = false;
      callProcessingRef.current = true;
      clearCallCapture();
      setCallActive(true);
      setCallMicPaused(false);
      setCallConnecting(false);
      setCallBusy(true);
      setCallTranscript('');
      setCallLastUtterance('');
      setCallReply('');
      if (session.greeting) await playCallResponse(session.greeting, signal);
      if (!signal.aborted) {
        callProcessingRef.current = false;
        setCallBusy(false);
        setCallStatus('Your turn');
        startCallRecognition();
      }
    } catch (error) {
      if (!signal.aborted) {
        callLifetimeRef.current = null;
        setCallConnecting(false);
        setCallStatus(error.message);
      }
    }
  }

  async function endVoiceCall() {
    const sessionId = callSessionIdRef.current;
    const started = callStartedAtRef.current;
    callLifetimeRef.current?.abort();
    callLifetimeRef.current = null;
    callSessionIdRef.current = null;
    callStartedAtRef.current = null;
    callActiveRef.current = false;
    callMicPausedRef.current = false;
    callProcessingRef.current = false;
    clearCallCapture();
    stopCallRecognition();
    setCallActive(false);
    setCallVoicePending(false);
    setCallConnecting(false);
    setCallBusy(false);
    setCallMicPaused(false);
    setCallTranscript('');
    setCallStatus(sessionId ? 'Call ended' : 'Call cancelled');
    if (!sessionId) return;
    const duration = Math.min(86400, Math.max(0, Math.floor((Date.now() - started) / 1000)));
    try {
      await finishCallRecord(sessionId, duration);
      await refreshCallHistory();
    } catch (error) {
      if (!callLifetimeRef.current) setCallError(error.message);
    }
  }

  function closeCall() {
    if (callLifetimeRef.current) void endVoiceCall();
    setIncomingCall(false);
    setCallOpen(false);
  }

  useEffect(() => () => {
    callLifetimeRef.current?.abort();
    callActiveRef.current = false;
    window.clearTimeout(callRestartTimerRef.current);
    window.clearTimeout(callSilenceTimerRef.current);
    const recognition = callRecognitionRef.current;
    callRecognitionRef.current = null;
    try { recognition?.abort(); } catch {}
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem('sylus-auto-read', autoReadEnabled ? 'true' : 'false'); } catch {}
    if (!autoReadEnabled || !chatReady) { autoReadQueueRef.current = []; return; }
    if (callLifetimeRef.current) { messages.filter(message => message.role === 'assistant').forEach(message => autoReadSeenRef.current.add(message.id)); autoReadQueueRef.current = []; return; }
    if (!autoReadBaselineRef.current) {
      messages.filter(message => message.role === 'assistant').forEach(message => autoReadSeenRef.current.add(message.id));
      autoReadBaselineRef.current = true;
      return;
    }
    for (const message of messages) {
      if (message.role === 'assistant' && !autoReadSeenRef.current.has(message.id)) {
        autoReadSeenRef.current.add(message.id);
        autoReadQueueRef.current.push(message.id);
      }
    }
    if (!speakingMessageId && !playingAudioId && autoReadQueueRef.current.length) {
      const nextId = autoReadQueueRef.current.shift();
      const nextMessage = messages.find(message => message.id === nextId);
      if (nextMessage) readAloud(nextMessage);
    }
  }, [messages, autoReadEnabled, chatReady, speakingMessageId, playingAudioId, audioBuffers, audioErrors]);

  async function refreshApp() {
    setNotice('Refreshing the app…');
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map(registration => registration.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(key => caches.delete(key)));
      }
    } catch {}
    window.location.reload();
  }

  async function uploadImage(file) {
    if (!file || !connected || uploadingImage) return;
    setUploadingImage(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/media/upload`, { method: 'POST', credentials: 'include', body: form });
      if (!response.ok) { const failure = await response.json().catch(() => ({})); throw new Error(failure.detail || 'Image upload failed.'); }
      const turn = await response.json();
      await refreshMessages();
      setNotice(turn.assistant_messages?.length
        ? 'Image shared. Sylus has replied.'
        : 'Image saved. Sylus could not reply just now; you can try again in a moment.');
    } catch (error) { setNotice(error.message); }
    finally { setUploadingImage(false); if (imageInputRef.current) imageInputRef.current.value = ''; }
  }

  async function generateImage(event) {
    event.preventDefault();
    if (!imagePrompt.trim() || !connected || generatingImage) return;
    setGeneratingImage(true);
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/media/generate`, { method: 'POST', headers, credentials: 'include', body: JSON.stringify({ prompt: imagePrompt.trim(), caption: 'I thought you might like this.' }) });
      if (!response.ok) { const failure = await response.json().catch(() => ({})); throw new Error(failure.detail || 'Image generation failed.'); }
      const message = await response.json();
      setMessages(current => [...current, message]);
      setImagePrompt('');
      setActive('chat');
      setNotice('Image generated and saved privately');
    } catch (error) { setNotice(error.message); }
    finally { setGeneratingImage(false); }
  }

  async function refreshMessages() {
    const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/messages`, { headers, credentials: 'include' });
    if (!response.ok) throw new Error('Could not refresh the conversation.');
    setMessages((await response.json()).filter(m => m.role !== 'system'));
  }

  function beginEditMessage(message) {
    setEditingMessageId(message.id);
    setEditingMessageText(message.text);
  }

  async function saveMessageEdit(messageId) {
    if (!editingMessageText.trim() || messageActionBusy) return;
    setMessageActionBusy(true);
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/messages/${messageId}`, { method: 'PATCH', headers, credentials: 'include', body: JSON.stringify({ text: editingMessageText.trim() }) });
      if (!response.ok) { const failure = await response.json().catch(() => ({})); throw new Error(failure.detail || 'Could not edit your message.'); }
      const turn = await response.json();
      setEditingMessageId(null);
      const sylusBubbles = turn.assistant_messages?.length ? turn.assistant_messages : (turn.assistant_message ? [turn.assistant_message] : []);
      setMessages(current => [...current.filter(message => new Date(message.created_at) < new Date(turn.user_message.created_at) && !message.id.startsWith('pending-')), turn.user_message, ...sylusBubbles]);
      setNotice('Message revised. Sylus has replied from this point.');
      const memoryResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/memories`, { headers, credentials: 'include' });
      if (memoryResponse.ok) setMemories(await memoryResponse.json());
    } catch (error) { await refreshMessages(); setNotice(error.message); }
    finally { setMessageActionBusy(false); }
  }

  async function deleteMessage(messageId) {
    if (!window.confirm('Delete this message and remove everything after it from the active conversation? The old messages are kept in the private archive.')) return;
    setMessageActionBusy(true);
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/messages/${messageId}`, { method: 'DELETE', headers, credentials: 'include' });
      if (!response.ok) throw new Error('Could not delete this message.');
      await refreshMessages();
      setNotice('Message deleted. The later conversation was archived.');
    } catch (error) { setNotice(error.message); }
    finally { setMessageActionBusy(false); }
  }

  async function resetChat() {
    if (!connected || messageActionBusy) return;
    if (!window.confirm('STEP 1 OF 3 · Start a completely new Sylus world? This permanently erases all conversations and archives, saved memories, bond progress, voice-call records, shared images, reference photos, appearance notes, and additional-person collections. Your owner login and this device’s push subscription will remain.')) return;
    if (!window.confirm('STEP 2 OF 3 · This cannot be undone. Sylus and Umi’s reference collections will be kept but emptied, and contact preferences will return to their default settings. Continue?')) return;
    if (window.prompt('STEP 3 OF 3 · Type DELETE to permanently confirm.') !== 'DELETE') { setNotice('Reset cancelled. Nothing was deleted.'); return; }
    setMessageActionBusy(true);
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/reset-all`, { method: 'DELETE', headers, credentials: 'include' });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(failure.detail || 'Could not erase the chat and memories.');
      }
      setMessages([]);
      setMemories([]);
      setBond(null);
      draft.set('');
      setStickerPickerOpen(false);
      setAudioBuffers({});
      setAudioErrors({});
      setPlayingAudioId(null);
      autoReadQueueRef.current = [];
      autoReadSeenRef.current.clear();
      setCallHistory([]);
      setVisualLibrary([]);
      setVisualNoteDrafts({});
      setSylusAvatar('');
      setUmiAvatar('');
      try { window.localStorage.removeItem('sylus-avatar'); window.localStorage.removeItem('umi-avatar'); } catch {}
      setProactiveSettings(current => current ? { ...current, messages_enabled: true, min_idle_minutes: 60, min_interval_minutes: 15 } : current);
      setCallSettings(current => current ? { ...current, calls_enabled: true, no_call_until: null, no_call_reason: null } : current);
      setNotice('Everything has been reset. A completely new chapter starts here.');
    } catch (error) { setNotice(error.message); }
    finally { setMessageActionBusy(false); }
  }

  async function rewindToMessage(messageId) {
    if (!window.confirm('Rewind the active conversation to this message? Everything after it will be archived, not permanently erased. If this is one of your messages, Sylus will answer it again.')) return;
    setMessageActionBusy(true);
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/messages/${messageId}/rewind`, { method: 'POST', headers, credentials: 'include' });
      if (!response.ok) { const failure = await response.json().catch(() => ({})); throw new Error(failure.detail || 'Could not rewind the conversation.'); }
      const result = await response.json();
      await refreshMessages();
      setNotice(result.assistant_messages?.length || result.assistant_message ? 'Conversation rewound. Sylus has replied again.' : 'Conversation rewound. Later messages remain in the private archive.');
      const memoryResponse = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/memories`, { headers, credentials: 'include' });
      if (memoryResponse.ok) setMemories(await memoryResponse.json());
    } catch (error) { setNotice(error.message); }
    finally { setMessageActionBusy(false); }
  }

  async function createMemory(event) {
    event.preventDefault();
    if (!memoryContent.trim() || !connected || memoryBusy) return;
    setMemoryBusy(true);
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/memories`, { method: 'POST', headers, credentials: 'include', body: JSON.stringify({ category: memoryCategory, content: memoryContent.trim(), confidence: 0.9, sensitivity: memorySensitivity }) });
      if (!response.ok) throw new Error('Could not save this memory.');
      const memory = await response.json();
      setMemories(current => [memory, ...current]);
      setMemoryContent('');
      setMemorySensitivity('normal');
      setMemoryFormOpen(false);
      setNotice('Memory saved to your private database');
    } catch (error) { setNotice(error.message); }
    finally { setMemoryBusy(false); }
  }

  function beginEditMemory(memory) {
    setEditingMemoryId(memory.id);
    setEditMemoryCategory(memory.category);
    setEditMemoryContent(memory.content);
    setEditMemorySensitivity(memory.sensitivity || 'normal');
  }

  async function saveMemoryEdit(memoryId) {
    if (!editMemoryContent.trim() || memoryBusy) return;
    setMemoryBusy(true);
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/memories/${memoryId}`, { method: 'PATCH', headers, credentials: 'include', body: JSON.stringify({ category: editMemoryCategory, content: editMemoryContent.trim(), sensitivity: editMemorySensitivity }) });
      if (!response.ok) throw new Error('Could not update this memory.');
      const updated = await response.json();
      setMemories(current => current.map(m => m.id === memoryId ? updated : m));
      setEditingMemoryId(null);
      setNotice('Memory updated');
    } catch (error) { setNotice(error.message); }
    finally { setMemoryBusy(false); }
  }

  async function removeMemory(memoryId) {
    if (!window.confirm('Delete this memory permanently?')) return;
    try {
      const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/memories/${memoryId}`, { method: 'DELETE', headers, credentials: 'include' });
      if (!response.ok) throw new Error('Could not delete this memory.');
      setMemories(current => current.filter(m => m.id !== memoryId));
      setNotice('Memory deleted');
    } catch (error) { setNotice(error.message); }
  }

  useEffect(() => { if (apiUrl) connect(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (active !== 'bond' || !connected) return;
    const controller = new AbortController();
    let refreshing = false;
    async function refresh() {
      if (refreshing || document.hidden) return;
      refreshing = true;
      try {
        const response = await fetch(`${apiUrl.replace(/\/$/, '')}/v1/bond`, {
          headers, credentials: 'include', signal: controller.signal,
        });
        if (response.ok) {
          const value = await response.json();
          if (!controller.signal.aborted) setBond(value);
        }
      } catch {
        // Keep the most recent snapshot during a temporary disconnect.
      } finally {
        refreshing = false;
      }
    }
    void refresh();
    const interval = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [active, connected, apiUrl, headers]);

  async function disconnect() {
    setIncomingCall(false);
    setCallOpen(false);
    if (callLifetimeRef.current) await endVoiceCall();
    try { await fetch(`${apiUrl.replace(/\/$/, '')}/v1/session`, { method: 'DELETE', headers, credentials: 'include' }); } catch {}
    setOwnerPassword(''); setConnected(false); setChatReady(false); setMessages([]); messageQueue.current = []; if (queueTimer.current) window.clearTimeout(queueTimer.current); setReplyStatus(''); setReplyError(''); setMemories([]); setTimeContext(null);
    setVisualLibrary([]); setCallHistory([]); setCallTranscriptDetails({}); callSessionIdRef.current=null;
    setNotice('Signed out · private data remains on the server');
  }

  const messageTimes = useMemo(() => {
    const zone = timeContext?.timezone;
    const date = new Intl.DateTimeFormat(undefined, { timeZone: zone, dateStyle: 'medium' });
    const time = new Intl.DateTimeFormat(undefined, { timeZone: zone, hour: 'numeric', minute: '2-digit' });
    return messages.map(message => {
      const timestamp = new Date(message.created_at);
      return { day: date.format(timestamp), time: time.format(timestamp) };
    });
  }, [messages, timeContext?.timezone]);

  const currentTab = tabs.find(t => t.id === active);
  return <div className="app-shell">
    <div className="ambient ambient-one" /><div className="ambient ambient-two" />
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
      <div className="brand-lockup">
        <div className="brand-mark" aria-label="SYLUS emblem"><span className="brand-monogram">S</span><span className="brand-mark-flare">✦</span></div>
        <div><div className="brand-name">SYLUS</div><div className="brand-sub">A WORLD OF OUR OWN</div></div>
        <button className="icon-button close-menu" onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={18}/></button>
      </div>
      <div className="side-divider" />
      <div className="nav-caption">YOUR SPACE</div>
      <nav>{tabs.map(({id,label,icon:Icon}) => <button key={id} className={`nav-item ${active === id ? 'active' : ''}`} aria-current={active === id ? 'page' : undefined} onClick={() => {setActive(id);setMobileMenu(false);}}><Icon size={17} strokeWidth={1.65}/><span>{label}</span>{id === 'memories' && memories.length > 0 && <span className="nav-count">{memories.length}</span>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="privacy-note"><LockKeyhole size={13}/><span>Private companion</span></div>
      </div>
    </aside>

    <main className="main-panel" ref={mainPanel}>
      <header className="topbar">
        <button className="icon-button mobile-menu" onClick={() => setMobileMenu(true)} aria-label="Open menu"><Menu size={20}/></button>
        <div className="breadcrumb"><span>SYLUS</span><span className="crumb-slash">/</span><strong>{currentTab?.label || 'Our conversations'}</strong></div>
        <div className="topbar-right"><span className={`connection-dot ${connected ? 'online' : ''}`}/><span className="connection-label">{connected ? (chatReady ? 'PRIVATE SESSION' : 'SESSION · SETUP NEEDED') : 'OFFLINE PREVIEW'}</span><button className="icon-button app-refresh-button" onClick={refreshApp} aria-label="Refresh app and load latest deployment" title="Refresh app and load latest deployment"><RefreshCw size={17}/></button></div>
      </header>

      {active === 'chat' && <section className="chat-view">
        <div className="chat-contact">
          <div className="chat-contact-main">
            <div className="chat-contact-identity">
              <div className="chat-contact-avatar">{sylusAvatar ? <img src={sylusAvatar} alt=""/> : <span aria-hidden="true">S</span>}</div>
              <div><h1 className="chat-contact-title">Sylus</h1><span className="chat-contact-kind">Private conversation</span></div>
            </div>
            <div className="chat-contact-actions">
              <button className="contact-history" aria-label="Call history" onClick={() => setActive('calls')}><History size={16}/><span>History</span></button>
              <button className="contact-call" onClick={beginVoiceCall} disabled={!callReady}><Phone size={16}/> Call Sylus</button>
            </div>
          </div>
          <div className="chat-contact-tools">
            <ConversationClock context={timeContext}/>
            <div className="chat-tools">
              <button className={`chat-control-chip ${selectionMode ? 'is-active' : ''}`} onClick={() => {setSelectionMode(value => !value);setSelectedMessageIds([]);}}>
                {selectionMode ? 'Done selecting' : 'Select'}
              </button>
              {selectionMode && <button className="chat-control-chip" disabled={!selectedMessageIds.length} onClick={copySelectedMessages}>
                Copy ({selectedMessageIds.length})
              </button>}
              <button className={`chat-control-chip ${autoReadEnabled ? 'active' : ''}`}
                onClick={() => {
                  if (!autoReadEnabled) {
                    messages.filter(message => message.role === 'assistant').forEach(message => autoReadSeenRef.current.add(message.id));
                    autoReadBaselineRef.current = true;
                  } else autoReadQueueRef.current = [];
                  setAutoReadEnabled(value => !value);
                }} disabled={!connected || !timeContext?.voice_ready} aria-pressed={autoReadEnabled}>
                <Volume2 size={14}/> Read aloud
              </button>
            </div>
          </div>
        </div>
        <div className="chat-stage">
          {messages.length === 0 ? <div className="empty-state">
            <div className="sigil-wrap"><div className="sigil-ring ring-one"/><div className="sigil-ring ring-two"/><div className="sigil-center"><Crown size={31} strokeWidth={1}/></div><span className="sigil-star star-a">✧</span><span className="sigil-star star-b">✦</span><span className="sigil-star star-c">·</span></div>
            <h2>{connected ? 'Well, look who’s here.' : 'Your private conversation'}</h2>
            <p>{connected ? (chatReady ? 'Send Sylus a message to get started.' : 'Connect a chat model on your private server.') : 'Sign in to open your conversation with Sylus.'}</p>
            {!connected && <button className="primary-button chat-sign-in" onClick={() => { openOwnerAccess.current = true; setActive('settings'); }}>Sign in</button>}
          </div> : <div className="message-list" ref={messageListRef} aria-live="polite" aria-relevant="additions text">{messages.map((m, index) => {
            const { day, time } = messageTimes[index];
            const previousDay = messageTimes[index - 1]?.day;
            return <React.Fragment key={m.id}>
              {day !== previousDay && <div className="chat-day">{day}</div>}
              <div className={`message-row ${m.role === 'user' ? 'mine' : 'theirs'}`}>{selectionMode && <input aria-label="Select message" type="checkbox" checked={selectedMessageIds.includes(m.id)} onChange={() => toggleMessageSelection(m.id)} style={{alignSelf:'center',accentColor:'#c7a078',width:18,height:18}}/>}<div className="message-avatar">{m.role === 'user' ? (umiAvatar ? <img src={umiAvatar} alt="Your avatar"/> : 'U') : (sylusAvatar ? <img src={sylusAvatar} alt="Sylus avatar"/> : <Crown size={15}/>)}</div><div className="message-content"><div className="message-author">{m.role === 'user' ? 'YOU' : 'SYLUS'} <span>{time}</span></div>{editingMessageId === m.id ? <div className="message-edit-box"><textarea value={editingMessageText} onChange={e => setEditingMessageText(e.target.value)} rows={3} maxLength={12000}/><div className="message-edit-actions"><button className="text-action" onClick={() => setEditingMessageId(null)}>Cancel</button><button className="text-action" disabled={messageActionBusy || !editingMessageText.trim()} onClick={() => saveMessageEdit(m.id)}>{messageActionBusy ? 'Saving…' : 'Save & rewind'}</button></div></div> : <div className="message-bubble">{renderMessageText(m.text)}{m.media_url && <img className="chat-image" src={m.media_url} alt="Image shared in our private conversation" loading="lazy"/>}{renderWebAttachments(m.attachments)}</div>}{m.role === 'assistant' && <button className="text-action read-aloud-button" disabled={!timeContext?.voice_ready || speakingMessageId === m.id} onClick={() => readAloud(m)}>{speakingMessageId === m.id ? 'Preparing voice…' : !timeContext?.voice_ready ? 'Voice setup needed' : audioErrors[m.id] ? 'Retry voice' : audioBuffers[m.id] ? (playingAudioId === m.id ? 'Pause voice' : 'Play voice again') : 'Read aloud'}</button>}{audioErrors[m.id] && <p className="field-help" role="alert">{audioErrors[m.id]}</p>}{audioBuffers[m.id] && <div className="message-audio-controls"><button className="text-action" onClick={() => readAloud(m)}>{playingAudioId === m.id ? 'Pause voice' : 'Play voice'}</button><span className="field-help">{Math.round(audioBuffers[m.id].duration)} sec</span></div>}<div className="message-actions">{m.role === 'assistant' && <></>}{m.role === 'user' && editingMessageId !== m.id && <><button className="text-action" disabled={messageActionBusy} onClick={() => beginEditMessage(m)}>Edit</button><button className="text-action danger-action" disabled={messageActionBusy} onClick={() => deleteMessage(m.id)}>Delete</button></>}<button className="text-action" disabled={messageActionBusy} onClick={() => rewindToMessage(m.id)}>Rewind here</button></div></div></div></React.Fragment>; })}
          {composerNotice && <div className="composer-feedback" role="alert">{composerNotice}</div>}{replyStatus === 'waiting' && <div className="chat-presence waiting" role="status"><span className="presence-dot"/><span>{ownerTyping ? "Take your time — I’m listening…" : "Waiting for you to finish…"}</span></div>}{sending && <div className="typing-row" role="status" aria-label="Sylus is thinking"><div className="message-avatar"><Crown size={15}/></div><div className="typing-bubble"><span/><span/><span/></div><span className="presence-caption">Sylus is thinking</span></div>}{replyStatus === 'silent' && <div className="chat-presence quiet" role="status"><span className="presence-dot"/><span>Sylus is quiet for now.</span></div>}{replyStatus === 'error' && <div className="chat-presence failed" role="alert"><span className="presence-dot"/><span>Message delivery failed. {replyError || 'Please try again.'}</span></div>}
        </div>}
        </div>
        <div className="composer-wrap"><form className="composer" onSubmit={sendMessage}><input ref={imageInputRef} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => uploadImage(e.target.files?.[0])}/><button type="button" className="composer-tool" title="Send an image" aria-label="Send an image" disabled={!connected || uploadingImage} onClick={() => imageInputRef.current?.click()}><Camera size={18}/></button><button type="button" className="composer-tool sticker-toggle" title="Choose a sticker" aria-label="Choose a sticker" disabled={!connected || !chatReady} onClick={() => setStickerPickerOpen(open => !open)}><Sparkles size={18}/></button><ComposerInput draft={draft} disabled={!connected || !chatReady}
          onTyping={handleDraftChange}
          placeholder={connected ? (chatReady ? 'Say something…' : 'Chat model not configured yet…') : 'Connect your private instance to begin…'}
          hint={sending ? 'Sending…' : replyStatus === 'waiting' ? 'Reading…' : uploadingImage ? 'Uploading…' : '↵ to send'}/>
        </form>{stickerPickerOpen && <div className="sticker-picker" role="group" aria-label="Sylus sticker collection"><div className="sticker-picker-heading"><span>OUR LITTLE COLLECTION</span><button type="button" className="text-action" onClick={() => setStickerPickerOpen(false)}>Close</button></div><div className="sticker-picker-tabs"><button type="button" className={stickerPickerTab === 'favorites' ? 'active' : ''} onClick={() => setStickerPickerTab('favorites')}>★ Favorites</button><button type="button" className={stickerPickerTab === 'all' ? 'active' : ''} onClick={() => setStickerPickerTab('all')}>All stickers</button></div><div className="sticker-picker-grid">{allStickerOptions.filter(sticker => stickerPickerTab === 'all' || (sticker.custom ? sticker.is_favorite : favoriteStickerIds.includes(sticker.id))).map(sticker => <div className="sticker-option-wrap" key={sticker.id}><button type="button" className="sticker-option" onClick={() => addStickerToDraft(sticker)}><img className="sticker-art" src={sticker.src} alt="" loading="lazy"/><span>{sticker.label}</span></button><button type="button" className={((sticker.custom && sticker.is_favorite) || (!sticker.custom && favoriteStickerIds.includes(sticker.id))) ? 'sticker-star is-favorite' : 'sticker-star'} onClick={() => toggleStickerFavorite(sticker)} aria-label="Toggle favorite"><Star size={14} fill={((sticker.custom && sticker.is_favorite) || (!sticker.custom && favoriteStickerIds.includes(sticker.id))) ? 'currentColor' : 'none'}/></button>{stickerPickerTab === 'all' && sticker.custom && <button type="button" className="sticker-delete" onClick={() => deletePrivateSticker(sticker)} aria-label={`Delete ${sticker.label}`} title="Delete sticker"><Trash2 size={13}/></button>}</div>)}</div>{stickerPickerTab === 'favorites' && !allStickerOptions.some(sticker => sticker.custom ? sticker.is_favorite : favoriteStickerIds.includes(sticker.id)) && <p className="field-help">No favorites yet. Open All Stickers and tap the star on the ones you want here.</p>}</div>}</div>
      </section>}


      {active === 'journal' && <Journal connected={connected} apiUrl={apiUrl} headers={headers}/>}
      {active === 'stickers' && <StickerStudio connected={connected} apiUrl={apiUrl} onSaved={refreshPrivateStickers} setNotice={setNotice}/>}
      {active === 'calls' && <section className="content-view call-history-view">
        <SectionHeader title="Call history" description="Review saved calls and open their transcripts.">
          <button className="secondary-button icon-label-button" onClick={() => setActive('chat')}><ArrowLeft size={16}/> Back to chat</button>
        </SectionHeader>
        <div className="call-history-toolbar"><div><Headphones size={17}/><span>{callHistory.length} saved {callHistory.length===1?'call':'calls'}</span></div><button className="secondary-button icon-label-button" onClick={refreshCallHistory} disabled={!connected}><RefreshCw size={14}/> Refresh</button></div>
        {!connected ? <div className="call-history-empty"><Headphones size={28}/><h2>Your private call archive</h2><p>Connect to see your saved calls.</p></div> : callHistory.length ? <div className="call-history-list">{[...callHistory].sort((a,b)=>new Date(b.started_at)-new Date(a.started_at)).map((call,index)=><article className="call-history-card" key={call.id}><div className="call-history-card-top"><div className="call-history-icon"><Phone size={17}/></div><div className="call-history-meta"><strong>Voice call with Sylus</strong><span>{new Date(call.started_at).toLocaleString([], {weekday:'short',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:timeContext?.timezone})}</span><small>{Math.floor((call.duration_seconds||0)/60)} min {(call.duration_seconds||0)%60} sec</small></div><button className="call-transcript-toggle" aria-expanded={expandedCallId===call.id} onClick={()=>loadCallTranscript(call.id)}>{expandedCallId===call.id?'Hide':'View'} transcript <ChevronDown size={14}/></button></div>{expandedCallId===call.id && <div className="call-transcript-scroll">{(callTranscriptDetails[call.id]?.transcript||[]).map((item,itemIndex)=><div className="call-transcript-entry" key={itemIndex}><span className="card-kicker">{item.role==='user'?'YOU':'SYLUS'}</span><p>{item.text}</p></div>)}{!(callTranscriptDetails[call.id]?.transcript||[]).length && <p className="field-help">No transcript was captured for this call.</p>}</div>}</article>)}</div> : <div className="call-history-empty"><Headphones size={28}/><h2>No calls saved yet</h2><p>Completed voice calls will appear here, newest first, with their date, time, duration, and transcript.</p></div>}
      </section>}

      {active === 'bond' && <section className="content-view"><div className="eyebrow"><span className="eyebrow-line"/> THE STORY WE BUILD</div><h1>Bond<span className="heading-period">.</span></h1><p className="subheading">A connection shaped by both the moments you share and the choices Sylus makes.</p>{bond ? <><BondActivity activity={bond.recent_activity}/><div className="feature-card bond-card"><div className="feature-symbol"><Heart size={25}/></div><div style={{flex:1,minWidth:0}}><span className="card-kicker">CHAPTER {bond.level || 1} OF 12</span><h2>{bond.stage}</h2><p>{bond.summary}</p></div><Sparkles className="card-sparkle" size={20}/></div><div style={{margin:'20px 0',padding:20,border:'1px solid rgba(180,150,120,.2)',borderRadius:18,background:'rgba(180,150,120,.035)'}}><div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',fontSize:'.82rem'}}><strong>LEVEL {bond.level || 1} · {bond.stage}</strong><span style={{opacity:.72}}>{Math.round(bond.level_progress || 0)}%</span></div><div style={{height:7,borderRadius:9,background:'rgba(180,150,120,.14)',overflow:'hidden',margin:'11px 0 9px'}}><span style={{display:'block',height:'100%',width:(bond.level_progress || 0)+'%',borderRadius:9,background:'linear-gradient(90deg,#8f6a5c,#d7b38a)',transition:'width .5s ease'}}/></div><p style={{fontSize:'.82rem',margin:0,opacity:.75}}>{bond.level >= 12 ? 'The deepest chapter. There is no score beyond this.' : (bond.points_to_next_level || 0)+' bond points to '+bond.next_stage+'.'}</p></div><div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:12,margin:'22px 0'}}>
{[{title:'YOUR SIDE',items:[['Affection',bond.affection],['Trust',bond.trust],['Familiarity',bond.familiarity],['Shared experiences',bond.shared_experiences],['Commitment',bond.commitment],['Vulnerability',bond.vulnerability],['Emotional safety',bond.emotional_safety],['Comfort',bond.comfort],['Consistency',bond.consistency]]},{title:'SYLUS’S SIDE',items:[['Affection',bond.sylus_affection],['Trust',bond.sylus_trust],['Familiarity',bond.sylus_familiarity],['Shared experiences',bond.sylus_shared_experiences],['Commitment',bond.sylus_commitment],['Vulnerability',bond.sylus_vulnerability],['Emotional safety',bond.sylus_emotional_safety],['Comfort',bond.sylus_comfort],['Consistency',bond.sylus_consistency]]}].map(group => <div key={group.title} style={{minWidth:0,padding:14,border:'1px solid rgba(180,150,120,.2)',borderRadius:16,background:'rgba(180,150,120,.025)'}}><div className="card-kicker" style={{marginBottom:16}}>{group.title}</div>{group.items.map(([label,value]) => <div key={label} style={{marginBottom:15}}><div style={{display:'flex',justifyContent:'space-between',gap:6,fontSize:'.75rem',marginBottom:7}}><span>{label}</span><span>{value || 0}%</span></div><div style={{height:5,borderRadius:9,background:'rgba(180,150,120,.14)',overflow:'hidden'}}><span style={{display:'block',height:'100%',width:(value || 0)+'%',borderRadius:9,background:'linear-gradient(90deg,#8f6a5c,#d7b38a)',transition:'width .4s ease'}}/></div></div>)}</div>)}</div><div style={{marginTop:24}}><div className="card-kicker" style={{marginBottom:12}}>THE TWELVE CHAPTERS</div><div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}>{(bond.all_stages || []).map(item => <div key={item.level} style={{padding:'10px 12px',borderRadius:11,border:'1px solid '+(item.level === bond.level ? 'rgba(199,160,120,.65)' : 'rgba(180,150,120,.14)'),background:item.level === bond.level ? 'rgba(180,150,120,.09)' : 'transparent',opacity:item.level > bond.level ? .52 : 1,fontSize:'.78rem'}}><span style={{color:'#c7a078',marginRight:7}}>{item.level <= bond.level ? '✦' : '◇'}</span>{item.name}</div>)}</div></div><p className="field-help" style={{marginTop:18}}>{bond.total_user_messages} messages from you · {bond.total_shared_turns} shared turns · {bond.your_contributions || 0} moments from you · {bond.sylus_contributions || 0} moments from Sylus · {bond.bond_points || 0} bond points</p><div style={{marginTop:24}}><div className="card-kicker" style={{marginBottom:12}}>RECENT MOMENTS</div>{bond.milestones?.length ? [...bond.milestones].reverse().map(item => <article key={item.key} style={{display:'flex',gap:14,padding:'16px 4px',borderBottom:'1px solid rgba(180,150,120,.15)'}}><span style={{color:'#c7a078'}}>✦</span><div><strong>{item.title}</strong>{/^(?:sylus(?:-call)?|message|call):/.test(item.key) && <small className="bond-moment-side">{item.key.startsWith('sylus') ? 'Sylus' : 'You'}</small>}<p style={{fontSize:'.85rem',margin:'5px 0',opacity:.8}}>{item.description}</p><small style={{opacity:.6}}>{new Date(item.date).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'})}</small></div></article>) : <p className="field-help">Your first meaningful milestones will appear here as they happen.</p>}</div></> : <div className="feature-card bond-card"><div className="feature-symbol"><Heart size={25}/></div><div><span className="card-kicker">OUR STORY</span><h2>{connected ? 'Gathering our history…' : 'A private connection.'}</h2><p>{connected ? 'The bond will update from your shared conversation history.' : 'Sign in to see your shared moments and milestones.'}</p></div></div>}<div className="small-note"><ShieldCheck size={15}/> Progress is earned through meaningful moments, not message volume alone.</div></section>}

      {active === 'memories' && <section className="content-view memory-library-view">
        <SectionHeader title="Memories" description="Find or update the details you’ve chosen to keep.">
          {connected && <button className="primary-button" onClick={() => setMemoryFormOpen(value => !value)}
            aria-expanded={memoryFormOpen} aria-controls="memory-add-form">
            {memoryFormOpen ? 'Close editor' : 'Add a memory'}
          </button>}
        </SectionHeader>
        {memoryFormOpen && connected && <form className="memory-editor" id="memory-add-form" onSubmit={createMemory}>
          <label className="field-label">WHERE DOES THIS BELONG?</label>
          <select className="settings-input" value={memoryCategory} onChange={e => setMemoryCategory(e.target.value)}>{MEMORY_SHELVES.slice(0,7).map(category => <option key={category} value={category}>{category}</option>)}</select>
          <label className="field-label">WHAT SHOULD WE REMEMBER?</label>
          <textarea className="settings-input memory-textarea" value={memoryContent} onChange={e => setMemoryContent(e.target.value)} rows={4} maxLength={4000} placeholder="For example: My youngest brother is… / I have always loved… / Something I want you to remember about your life in N109…"/>
          <label className="sensitive-toggle"><input type="checkbox" checked={memorySensitivity === 'sensitive'} onChange={e => setMemorySensitivity(e.target.checked ? 'sensitive' : 'normal')}/><span><strong>Mark as sensitive</strong><small>Kept in your private archive, but excluded from Sylus's automatic recall.</small></span></label>
          <p className="field-help">You can write about yourself, people close to you, a shared memory, or something about Sylus's own life that should stay part of your continuity.</p>
          <button className="primary-button" disabled={memoryBusy || !memoryContent.trim()}>{memoryBusy ? 'Saving…' : 'Keep this detail'}</button>
        </form>}
        {!connected ? <div className="feature-card"><LockKeyhole size={22}/><div><h2>Private memories</h2><p>Connect your private instance to view and manage saved memories.</p></div></div> : <>
          <div className="memory-library-tools">
            <input className="settings-input memory-search" type="search" aria-label="Search memories" value={memorySearch} onChange={e => setMemorySearch(e.target.value)} placeholder="Find a person, preference, project, or moment…"/>
            <div className="memory-shelf-tabs">{MEMORY_SHELVES.map(shelf => <button type="button" key={shelf} className={memoryFilter === shelf ? 'active' : ''} aria-pressed={memoryFilter === shelf} onClick={() => setMemoryFilter(shelf)}>{shelf}</button>)}</div>
          </div>
          {(() => {
            const filtered = memories.filter(m => (memoryFilter === 'Everything' || memoryShelf(m) === memoryFilter) && (!memorySearch.trim() || (m.content + ' ' + m.category).toLowerCase().includes(memorySearch.trim().toLowerCase())));
            return filtered.length ? <><div className="memory-results-note">{filtered.length} {filtered.length === 1 ? 'detail' : 'details'} · {memoryFilter === 'Everything' ? 'complete archive' : memoryFilter.toLowerCase()}</div><div className="memory-list">{filtered.map(m => <article className="memory-card" key={m.id}><div className="memory-icon"><Star size={16}/></div><div className="memory-main">{editingMemoryId === m.id ? <><label className="field-label">COLLECTION</label><select className="settings-input" value={editMemoryCategory} onChange={e => setEditMemoryCategory(e.target.value)}>{!MEMORY_SHELVES.slice(0,7).includes(editMemoryCategory) && <option value={editMemoryCategory}>{editMemoryCategory} · legacy</option>}{MEMORY_SHELVES.slice(0,7).map(category => <option key={category} value={category}>{category}</option>)}</select><label className="field-label">MEMORY NOTE</label><textarea className="settings-input memory-textarea" rows={3} value={editMemoryContent} onChange={e => setEditMemoryContent(e.target.value)}/><label className="sensitive-toggle"><input type="checkbox" checked={editMemorySensitivity === 'sensitive'} onChange={e => setEditMemorySensitivity(e.target.checked ? 'sensitive' : 'normal')}/><span><strong>Mark as sensitive</strong><small>Excluded from automatic recall.</small></span></label><div className="memory-actions"><button className="primary-button" onClick={() => saveMemoryEdit(m.id)} disabled={memoryBusy}>Save</button><button className="secondary-button" onClick={() => setEditingMemoryId(null)}>Cancel</button></div></> : <><div className="card-kicker">{memoryShelf(m)}{m.source === 'conversation_auto' ? ' · REMEMBERED IN CONVERSATION' : ' · ADDED BY YOU'}</div><p>{m.content}</p><small>Kept {new Date(m.created_at).toLocaleDateString()} · {m.sensitivity === 'sensitive' ? 'private / not recalled' : 'available for relevant recall'}</small><div className="memory-actions"><button className="text-action" onClick={() => beginEditMemory(m)}>Edit</button><button className="text-action danger-action" onClick={() => removeMemory(m.id)}>Delete</button></div></>}</div></article>)}</div></> : <div className="feature-card"><BookHeart size={22}/><div><h2>{memorySearch ? 'No matching notes.' : 'Nothing in this collection yet.'}</h2><p>{memorySearch ? 'Try another word or choose Everything to search the full archive.' : 'When a lasting detail belongs here, it will have a place. You can also add one yourself.'}</p></div></div>;
          })()}
        </>}
      </section>}

      {active === 'gallery' && <section className="content-view gallery-view">
        <SectionHeader title="Gallery" description="Images shared or created in your conversation."/>
        <GalleryImages images={messages.filter(message => message.media_url).reverse()}/>
        <details className="gallery-create">
          <summary>Create an image</summary>
          <form className="image-generator-card" onSubmit={generateImage}>
            <label htmlFor="gallery-prompt" className="field-label">Describe a scene</label>
            <textarea id="gallery-prompt" className="settings-input image-prompt" value={imagePrompt}
              onChange={event => setImagePrompt(event.target.value)} rows={3} maxLength={1800}
              placeholder="Describe the scene you want Sylus to appear in…"/>
            <button className="primary-button" type="submit"
              disabled={!connected || !timeContext?.image_generation_ready || !imagePrompt.trim() || generatingImage}>
              {generatingImage ? 'Creating…' : 'Generate image'}
            </button>
            {(!connected || !timeContext?.image_generation_ready) && <p className="field-help">Image generation requires a connected image provider.</p>}
            <p className="field-help" role="status">{notice}</p>
          </form>
        </details>
      </section>}

      {active === 'sounds' && <RingtoneStudio connected={connected} apiUrl={apiUrl} onSaved={() => {}}/>}

      {active === 'settings' && <section className="content-view settings-view">
        <SectionHeader title="Settings" description="Manage your connection, appearance, and how Sylus contacts you."/>
        <nav className="settings-jump" aria-label="Settings sections">
          {[
            ['access', 'Owner access'], ['profile', 'Profile'], ['references', 'References'],
            ...(connected && timeContext?.timezone ? [['time', 'Timezone']] : []),
            ['media', 'Images & voice'], ['contact', 'Contact'],
          ].map(([id, label]) => <button className="secondary-button" key={id} type="button" onClick={() => {
            const target = document.getElementById(`settings-${id}`);
            target?.scrollIntoView({ block: 'start' });
            target?.focus({ preventScroll: true });
          }}>{label}</button>)}
        </nav>
        <div className="settings-card avatar-editor-card" id="settings-profile" tabIndex={-1}><div className="settings-title"><div><span className="card-kicker">MAKE THIS WORLD YOURS</span><h2>Profile pictures</h2></div><Camera size={19}/></div><p className="field-help">Choose or replace either picture whenever you like. Images are resized and saved only in this browser on this device; they are not uploaded to the server.</p><div className="avatar-editor-grid"><div className="avatar-editor-person"><div className="avatar-preview sylus-preview">{sylusAvatar ? <img src={sylusAvatar} alt="Sylus profile preview"/> : <Crown size={28}/>}</div><strong>SYLUS</strong><span>His picture</span><input ref={sylusAvatarInput} className="visually-hidden" type="file" accept="image/*" onChange={e => { updateAvatar('sylus', e.target.files?.[0]); e.target.value = ''; }}/><div className="avatar-editor-actions"><button className="primary-button" onClick={() => sylusAvatarInput.current?.click()}>Choose picture</button>{sylusAvatar && <button className="text-action" onClick={() => resetAvatar('sylus')}>Reset</button>}</div></div><div className="avatar-editor-person"><div className="avatar-preview umi-preview">{umiAvatar ? <img src={umiAvatar} alt="Your profile preview"/> : 'U'}</div><strong>YOU / UMI</strong><span>Your picture</span><input ref={umiAvatarInput} className="visually-hidden" type="file" accept="image/*" onChange={e => { updateAvatar('umi', e.target.files?.[0]); e.target.value = ''; }}/><div className="avatar-editor-actions"><button className="primary-button" onClick={() => umiAvatarInput.current?.click()}>Choose picture</button>{umiAvatar && <button className="text-action" onClick={() => resetAvatar('umi')}>Reset</button>}</div></div></div></div><div className="settings-card visual-memory-settings">
          <div className="settings-title settings-anchor" id="settings-references" tabIndex={-1}><div><span className="card-kicker">VISUAL CONTINUITY</span><h2>Reference library</h2></div><Image size={19}/></div>
          <p className="field-help">Upload clear reference images for Sylus and Umi/MC, and manage other people separately. Sylus's labelled references and saved appearance notes guide image understanding and generation. The current FLUX generator uses their text descriptions rather than directly conditioning on the photo pixels, so exact face matching is not guaranteed. Real people are not automatically identified by face; unfamiliar people stay pending until you name them.</p>
          {visualLibrary.map(person=><article key={person.id} style={{padding:'14px 0',borderBottom:'1px solid rgba(180,150,120,.14)'}}>
            <div style={{display:'flex',justifyContent:'space-between',gap:10,alignItems:'center',flexWrap:'wrap'}}>
              <div><strong>{person.display_name}</strong><div className="field-help">{person.category==='sylus'?'Sylus reference':person.category==='owner'?'Umi / MC reference':person.status==='pending'?'Pending your label':'Other person'} · {(person.images||[]).length} images</div></div>
              {person.category==='other' && <button className="text-action" onClick={async()=>{const name=window.prompt('Name this person:',person.display_name);if(!name?.trim())return;const r=await fetch(apiUrl.replace(/\/$/,'')+`/v1/visual-memory/identities/${person.id}`,{method:'PATCH',headers,credentials:'include',body:JSON.stringify({display_name:name.trim(),status:'confirmed'})});if(r.ok)refreshVisualLibrary();}}>Name / confirm</button>}
              {person.category==='other' && <button className="text-action danger-action" onClick={async()=>{if(!window.confirm('Delete this person and all their reference images?'))return;const r=await fetch(apiUrl.replace(/\/$/,'')+`/v1/visual-memory/identities/${person.id}`,{method:'DELETE',headers,credentials:'include'});if(r.ok)refreshVisualLibrary();}}>Delete person</button>}
            </div>
            <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'10px 0'}}>
              {(person.images||[]).map(image=><div key={image.id} style={{width:84}}>
                <img src={apiUrl.replace(/\/$/,'')+image.url} alt={image.filename} style={{width:84,height:84,objectFit:'cover',borderRadius:10}}/>
                <button className="text-action danger-action" onClick={()=>deleteVisualImage(image.id)}>Remove</button>
                <div className="field-help">{image.source==='auto'?'Auto-saved':'Uploaded'}</div>
              </div>)}
            </div>
            <div style={{margin:'12px 0',padding:14,border:'1px dashed rgba(199,160,120,.42)',borderRadius:14,background:'rgba(180,150,120,.045)'}}>
              <div className="field-help" style={{marginBottom:9}}>ADD A REFERENCE PHOTO · JPG, PNG, WEBP, GIF, AVIF OR HEIC · MAX 8 MB</div>
              <input
                id={`visual-reference-${person.id}`}
                type="file"
                accept="image/*,.heic,.heif,.avif"
                disabled={!connected||visualBusy}
                style={{position:'absolute',width:1,height:1,opacity:0,pointerEvents:'none'}}
                onChange={e=>{const file=e.target.files?.[0];if(file)uploadVisualReference(person.id,file);e.target.value='';}}
              />
              <button type="button" className="primary-button" style={{display:'inline-flex',alignItems:'center',gap:8,cursor:'pointer',opacity:!connected||visualBusy?0.55:1}} disabled={!connected||visualBusy} onClick={()=>document.getElementById(`visual-reference-${person.id}`)?.click()}>
                <Camera size={15}/>{visualBusy ? 'Uploading…' : 'Choose image from device'}
              </button>
              {visualUploadStatus[person.id] && <div className="field-help" role="status" aria-live="polite" style={{marginTop:9}}>{visualUploadStatus[person.id]}</div>}
            </div>
            <textarea className="settings-input memory-textarea" rows={2} value={visualNoteDrafts[person.id] ?? person.notes ?? ''} onChange={e=>setVisualNoteDrafts(v=>({...v,[person.id]:e.target.value}))} placeholder="Appearance notes for Sylus to remember (hair, style, usual outfit)…"/>
            <button className="text-action" onClick={()=>saveVisualIdentityNotes(person.id,visualNoteDrafts[person.id] ?? person.notes ?? '')}>Save notes</button>
          </article>)}
          <form onSubmit={createVisualIdentity} style={{marginTop:16}}>
            <div className="card-kicker">ADD ANOTHER PERSON</div>
            <input className="settings-input" value={visualNameDraft} onChange={e=>setVisualNameDraft(e.target.value)} placeholder="Name or label (e.g. Luke, Kieran…)" maxLength={100}/>
            <textarea className="settings-input memory-textarea" rows={2} value={visualNotesDraft} onChange={e=>setVisualNotesDraft(e.target.value)} placeholder="Optional notes to help Sylus remember the context…"/>
            <button className="primary-button" type="submit" disabled={!connected||visualBusy||!visualNameDraft.trim()}>{visualBusy?'Saving…':'Create collection'}</button>
          </form>
        </div><div className="settings-card" id="settings-access" tabIndex={-1}><div className="settings-title"><div><span className="card-kicker">PRIVATE CONNECTION</span><h2>Owner access</h2></div><span className={`status-pill ${connected ? 'status-good' : ''}`}>{connected ? 'CONNECTED' : 'NOT CONNECTED'}</span></div><label className="field-label" htmlFor="owner-api-address">API ADDRESS</label><input id="owner-api-address" className="settings-input" value={apiUrl} onChange={e => setApiUrl(e.target.value)} placeholder="https://your-private-api.example.com"/><label className="field-label" htmlFor="owner-password">OWNER PASSWORD</label><input id="owner-password" className="settings-input" type="password" value={ownerPassword} onChange={e => setOwnerPassword(e.target.value)} placeholder="Your private owner password" autoComplete="current-password"/><p className="field-help">Your password is sent only to your private server. The server returns an HttpOnly session cookie; the password is not stored in this browser.</p><div className="settings-actions"><button className="primary-button" onClick={() => connect(true)} disabled={checking}>{checking ? 'Checking…' : connected ? 'Refresh connection' : 'Sign in privately'}</button>{connected && <button className="secondary-button" onClick={disconnect}>Disconnect</button>}</div><div className="connection-notice"><span className={`connection-dot ${connected ? 'online' : ''}`}/>{notice}</div></div>{connected && timeContext?.timezone && <OwnerTimezone apiUrl={apiUrl} headers={headers} context={timeContext} onUpdate={setTimeContext}/>}<div className="settings-card muted-card" id="settings-media" tabIndex={-1}><div className="settings-title"><div><span className="card-kicker">MEDIA & VOICE</span><h2>Images and read-aloud</h2></div><Camera size={19}/></div><p>Private image uploads: {connected ? 'available' : 'sign in to enable'}.</p><p>Image generation: {timeContext?.image_generation_ready ? 'provider configured' : 'waiting for Cloudflare credentials'}.</p><a className="license-link" href="https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/" target="_blank" rel="noreferrer">Cloudflare FLUX image model and setup</a><p className="field-help">Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in Render to enable generation and image understanding.</p><p>Image understanding: {timeContext?.vision_ready ? 'enabled' : 'not enabled'}.</p><a className="license-link" href="https://www.llama.com/llama3_2/license/" target="_blank" rel="noreferrer">Review Meta’s Llama 3.2 license and acceptable-use policy</a>{connected && !timeContext?.vision_ready && <button className="secondary-button" onClick={acceptVisionLicense} disabled={visionBusy || !timeContext?.image_generation_ready}>{visionBusy ? 'Enabling…' : 'I accept — enable image understanding'}</button>}<p>Read aloud: {timeContext?.voice_ready ? 'voice provider configured' : 'waiting for a designed voice and ElevenLabs credentials'}.</p><a className="license-link" href="https://elevenlabs.io/voice-design" target="_blank" rel="noreferrer">Design an original Sylus-inspired voice</a><p className="field-help">To enable it, add ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID in the Render service environment. Do not paste secrets into this chat.</p><p className="field-help">In-app voice calls use your browser microphone and the configured Sylus voice. Speech recognition is browser-managed; the app sends the resulting text to your private server. You can answer invitations in the app. Enable push to receive them while the app is closed.</p><label className="sensitive-toggle" style={{marginTop:12}}><input type="checkbox" checked={callCorrectionEnabled} onChange={e => {setCallCorrectionEnabled(e.target.checked);try{window.localStorage.setItem('sylus-call-correction',e.target.checked?'true':'false');}catch{}}}/><span><strong>AI speech cleanup during calls</strong><small>Correct likely names such as Sylus and obvious recognition errors without changing what you mean.</small></span></label></div><div className="settings-card muted-card" id="settings-contact" tabIndex={-1}><div className="settings-title"><div><span className="card-kicker">HIS INITIATIVE</span><h2>Proactive messages</h2></div><ShieldCheck size={19}/></div><p>{proactiveSettings ? 'Enabled · Sylus can initiate conversations and follow up when you have not replied.' : 'Sign in to check spontaneous messaging.'}</p><p className="field-help">No quiet hours. Sylus may start a text at any point after your last activity, based on the chance below. If he has not texted by the maximum inactivity limit, a message is triggered regardless of chance. Your replies reset the waiting period. Calls use a separate system and are not affected by these text settings.</p>{connected && proactiveSettings && <div className="field-control" style={{marginTop:14}}><label className="field-label" htmlFor="proactive-chance">PROACTIVE TEXT CHANCE · {proactiveSettings.chance_percent ?? 50}% PER CHECK</label><input id="proactive-chance" type="range" min="0" max="100" step="5" value={proactiveSettings.chance_percent ?? 50} onChange={e => setProactiveSettings(current => ({...current, chance_percent:Number(e.target.value)}))} onMouseUp={e => updateProactiveTiming({chance_percent:Number(e.currentTarget.value)})} onTouchEnd={e => updateProactiveTiming({chance_percent:Number(e.currentTarget.value)})} onKeyUp={e => updateProactiveTiming({chance_percent:Number(e.currentTarget.value)})} /><p className="field-help">Higher chance means he is more likely to send a text on each check.</p><label className="field-label" htmlFor="proactive-max-idle" style={{marginTop:12}}>MAXIMUM INACTIVITY · {proactiveSettings.max_idle_minutes ?? 60} MINUTES</label><input id="proactive-max-idle" className="settings-input" type="number" min="1" max="1440" value={proactiveSettings.max_idle_minutes ?? 60} onChange={e => setProactiveSettings(current => ({...current, max_idle_minutes:Number(e.target.value)}))} onBlur={e => updateProactiveTiming({max_idle_minutes:Math.max(1,Math.min(1440,Number(e.target.value)||60))})} /><p className="field-help">At this limit, a proactive text is sent even if the chance roll does not trigger one earlier.</p></div>}<div className="settings-divider"/><div className="settings-title"><div><span className="card-kicker">CALL INITIATIVE</span><h2>Call invitations</h2></div><Phone size={19}/></div><p>{callSettings ? 'Enabled · Sylus may send a private incoming-call invitation at any time, unless you have set a no-call boundary.' : 'Sign in to check call invitations.'}</p>{callSettings?.no_call_reason && <p className="field-help">Current boundary: {callSettings.no_call_reason}{callSettings.no_call_until ? ' Until ' + new Date(callSettings.no_call_until).toLocaleString([], {timeZone:timeContext?.timezone}) + '.' : ' This remains active until you explicitly allow calls again.'}</p>}<p className="field-help">Invitations arrive as Android notifications when push is enabled. Tapping one opens this app; you must accept before the microphone starts. There are no quiet hours or idle-time restrictions for call invitations. Invitations are less frequent late at night. An active no-call boundary pauses them.</p><div className="settings-divider"/><div className="settings-title"><div><span className="card-kicker">BACKGROUND DELIVERY</span><h2>Push notifications</h2></div><Bell size={19}/></div><p>{pushStatus?.subscribed ? 'This device is subscribed to Sylus notifications.' : pushStatus?.configured ? 'Push is ready. Notifications stay enabled on this device once browser permission is granted.' : 'Push delivery needs VAPID keys in the private server settings.'}</p>{connected && pushStatus?.configured && <button className="secondary-button" onClick={pushStatus.subscribed ? disablePushNotifications : enablePushNotifications} disabled={pushBusy}>{pushBusy ? 'Updating…' : pushStatus.subscribed ? 'Disable notifications on this device' : 'Keep notifications on'}</button>}<p className="field-help">The background scheduler checks about every 5 minutes; actual delivery can be delayed by GitHub Actions or Android battery settings. {pushStatus?.subscribed ? 'This device is registered for alerts; Sylus can send a notification when a proactive message is generated.' : 'This device is not registered yet. Enable notifications once and allow them in Android. SYLUS will restore the subscription automatically on later sign-ins.'} You can turn alerts off here or in Android Settings → Apps → Sylus → Notifications. Notifications contain only a short message preview.</p>{connected && pushStatus?.subscribed && <button className="secondary-button" onClick={testPushNotification} disabled={pushBusy}>{pushBusy ? 'Sending test…' : 'Send test notification'}</button>}
        </div>
        <div className="settings-card">
         <div className="settings-divider"/>
         <div className="settings-title"><div><span className="card-kicker" style={{color:'#c98a80'}}>A CLEAN BEGINNING</span><h2>Start a New World</h2></div><Trash2 size={19}/></div>
         <p className="field-help">Permanently erase conversations, archives, memories, bond progress, call history, shared images, reference photos, appearance notes, and additional-person collections. Your owner login and this device’s notification subscription remain connected.</p>
         <button className="secondary-button danger-action" onClick={resetChat} disabled={!connected||messageActionBusy}>{messageActionBusy ? 'Resetting…' : 'Reset everything and start over'}</button></div></section>}

      {callOpen && <VoiceCall
        avatar={sylusAvatar} incoming={incomingCall} connecting={callConnecting} active={callActive}
        listening={callListening} speaking={playingAudioId === 'voice-call'} busy={callBusy}
        micPaused={callMicPaused} voicePending={callVoicePending} ready={callReady} startedAt={callStartedAt} status={callStatus} error={callError}
        transcript={callTranscript} lastUtterance={callLastUtterance} reply={callReply}
        language={callRecognitionLanguage} onLanguageChange={event => {
          const value = event.target.value;
          setCallRecognitionLanguage(value);
          try { window.localStorage.setItem('sylus-call-language', value); } catch {}
        }}
        onAnswer={beginVoiceCall} onClose={closeCall} onEnd={endVoiceCall}
        onMicToggle={toggleCallMicrophone} onFinishSpeaking={finishCallSpeaking}
        onSkipVoice={() => callVoiceAbortRef.current?.abort()}
        onType={value => {
          if (!callMicPausedRef.current) {
            pauseCallMicrophone();
            setCallStatus('Microphone muted');
          }
          setCallTranscript(value);
        }}
        onSend={value => sendCallUtterance(value, 'text')}
      />}
      <footer className="page-footer"><span>SYLUS <i>·</i> A WORLD OF OUR OWN</span><span>BUILT FOR ONE, KEPT PRIVATE <span className="footer-star">✦</span></span></footer>
    </main>
    {mobileMenu && <button className="scrim" onClick={() => setMobileMenu(false)} aria-label="Close navigation"/>}
  </div>;
}

export default App;