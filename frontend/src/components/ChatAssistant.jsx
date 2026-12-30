import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Sparkles,
  X,
  Send,
  Settings,
  Trash2,
  Copy,
  Check,
  Mic,
  MicOff,
  ArrowRight,
  KeyRound,
  Cpu,
  Bot,
  User,
} from 'lucide-react';
import {
  GEMINI_MODELS,
  askChatAgent,
  clearGeminiSettings,
  getContextSuggestions,
  getGeminiSettings,
  saveGeminiSettings,
} from '../ai/chatEngine';

function renderInline(text, keyPrefix) {
  // Safe React JSX inline formatter for **bold**, *italic*, and `code`
  const tokens = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match;
  let i = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={`${keyPrefix}-b-${i}`} className="font-semibold text-white">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={`${keyPrefix}-c-${i}`}
          className="px-1.5 py-0.5 rounded bg-cyanx/10 border border-cyanx/25 font-mono text-[11px] text-cyanx break-all"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(
        <em key={`${keyPrefix}-i-${i}`} className="italic text-slate-300">
          {raw.slice(1, -1)}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
    i += 1;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

function FormattedMessage({ text }) {
  const blocks = useMemo(() => {
    const lines = String(text || '').split('\n');
    const out = [];
    let listItems = [];
    let listType = null;

    const flushList = (keySeed) => {
      if (!listItems.length) return;
      if (listType === 'ol') {
        out.push(
          <ol key={`ol-${keySeed}`} className="list-decimal list-inside space-y-1 my-1.5 pl-0.5">
            {listItems.map((li, idx) => (
              <li key={idx} className="leading-relaxed">
                {renderInline(li, `ol-${keySeed}-${idx}`)}
              </li>
            ))}
          </ol>
        );
      } else {
        out.push(
          <ul key={`ul-${keySeed}`} className="list-disc list-inside space-y-1 my-1.5 pl-0.5">
            {listItems.map((li, idx) => (
              <li key={idx} className="leading-relaxed">
                {renderInline(li, `ul-${keySeed}-${idx}`)}
              </li>
            ))}
          </ul>
        );
      }
      listItems = [];
      listType = null;
    };

    lines.forEach((rawLine, idx) => {
      const line = rawLine.trim();
      if (!line) {
        flushList(idx);
        return;
      }
      const olMatch = line.match(/^\d+\.\s+(.*)$/);
      const ulMatch = line.match(/^[-•*]\s+(.*)$/);
      if (olMatch) {
        if (listType !== 'ol') flushList(idx);
        listType = 'ol';
        listItems.push(olMatch[1]);
      } else if (ulMatch) {
        if (listType !== 'ul') flushList(idx);
        listType = 'ul';
        listItems.push(ulMatch[1]);
      } else {
        flushList(idx);
        out.push(
          <p key={`p-${idx}`} className="leading-relaxed my-1">
            {renderInline(line, `p-${idx}`)}
          </p>
        );
      }
    });

    flushList('end');
    return out;
  }, [text]);

  return <div className="space-y-0.5 text-[12.5px] text-slate-200">{blocks}</div>;
}

const WELCOME_MSG = {
  id: 'welcome',
  role: 'assistant',
  text: `Hi! I'm the **NEURONEX AI Assistant**.\n\nAsk me anything about **your scan results**, **deepfake detection**, **document verification**, **model accuracy**, or **AGENTIX 2K26**.\n\n*Need full open-ended Gemini AI answers? Click the **gear icon** above to optionally connect your own free Google AI Studio key.*`,
  mode: 'knowledge_agent',
  modelLabel: 'NeuroNex Knowledge Agent',
  actions: [],
  followUps: [],
};

export default function ChatAssistant() {
  const location = useLocation();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MSG]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [listening, setListening] = useState(false);

  const [geminiCfg, setGeminiCfg] = useState(() => getGeminiSettings());
  const [keyDraft, setKeyDraft] = useState(() => getGeminiSettings().apiKey);
  const [modelDraft, setModelDraft] = useState(() => getGeminiSettings().model);
  const [settingsSavedNote, setSettingsSavedNote] = useState('');

  const endRef = useRef(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);
  const streamTimerRef = useRef(null);

  const isGeminiLive = Boolean(geminiCfg.apiKey);
  const suggestions = useMemo(
    () => getContextSuggestions(location.pathname),
    [location.pathname]
  );

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 180);
    }
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open]);

  useEffect(() => {
    return () => {
      if (streamTimerRef.current) clearInterval(streamTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const streamAssistantMessage = (fullMsg) => {
    if (streamTimerRef.current) clearInterval(streamTimerRef.current);
    const words = String(fullMsg.text || '').split(/(\s+)/);
    const total = words.length;
    if (total <= 6) {
      setMessages((prev) => [...prev, fullMsg]);
      return;
    }

    const tempId = fullMsg.id;
    let cursor = 0;
    const chunkSize = Math.max(3, Math.ceil(total / 26));

    setMessages((prev) => [...prev, { ...fullMsg, text: words.slice(0, chunkSize).join('') }]);
    cursor = chunkSize;

    streamTimerRef.current = setInterval(() => {
      cursor += chunkSize;
      if (cursor >= total) {
        clearInterval(streamTimerRef.current);
        streamTimerRef.current = null;
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? fullMsg : m))
        );
      } else {
        const partial = words.slice(0, cursor).join('');
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, text: partial } : m))
        );
      }
    }, 26);
  };

  const handleSend = async (overrideText) => {
    const text = String(overrideText ?? input).trim();
    if (!text || loading) return;

    setInput('');
    setSettingsOpen(false);
    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
    };

    const historySnapshot = [...messages, userMsg];
    setMessages(historySnapshot);
    setLoading(true);

    try {
      const res = await askChatAgent({
        question: text,
        history: historySnapshot.filter((m) => m.id !== 'welcome'),
        pathname: location.pathname,
      });

      const botMsg = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.text,
        mode: res.mode,
        modelLabel: res.modelLabel,
        actions: res.actions || [],
        followUps: res.followUps || [],
      };
      setLoading(false);
      streamAssistantMessage(botMsg);
    } catch (err) {
      setLoading(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: `Sorry, something went wrong while replying: ${err.message}`,
          mode: 'knowledge_agent',
          modelLabel: 'Error',
          actions: [],
          followUps: [],
        },
      ]);
    }
  };

  const handleCopy = (id, text) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const handleClear = () => {
    if (streamTimerRef.current) clearInterval(streamTimerRef.current);
    setMessages([WELCOME_MSG]);
  };

  const handleToggleVoice = () => {
    if (!speechSupported) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SpeechRecognition();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleSaveSettings = (e) => {
    e.preventDefault();
    const saved = saveGeminiSettings({ apiKey: keyDraft, model: modelDraft });
    setGeminiCfg(saved);
    setSettingsSavedNote(
      saved.apiKey
        ? 'Connected! Future messages will use Gemini AI Live.'
        : 'Key cleared. Using built-in Knowledge Agent.'
    );
    setTimeout(() => setSettingsSavedNote(''), 2600);
  };

  const handleDisconnectKey = () => {
    clearGeminiSettings();
    setKeyDraft('');
    setGeminiCfg({ apiKey: '', model: modelDraft });
    setSettingsSavedNote('Disconnected. Back to built-in Knowledge Agent.');
    setTimeout(() => setSettingsSavedNote(''), 2600);
  };

  const latestAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  return (
    <>
      {/* Floating Gemini-style Chat Orb */}
      <AnimatePresence>
        {!open && (
          <motion.button
            key="neuronex-chat-fab"
            type="button"
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.7, opacity: 0 }}
            whileHover={{ scale: 1.07 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => setOpen(true)}
            aria-label="Open NEURONEX AI Assistant"
            className="fixed bottom-5 right-5 z-[85] group flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full bg-gradient-to-r from-electric via-violetx to-cyanx text-white shadow-[0_10px_36px_rgba(0,229,255,0.42)] border border-white/25 hover:shadow-[0_12px_42px_rgba(0,229,255,0.62)] transition-shadow"
          >
            <span className="relative flex items-center justify-center w-6 h-6">
              <motion.span
                animate={{ scale: [1, 1.55, 1], opacity: [0.55, 0, 0.55] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute inset-0 rounded-full bg-white/40"
              />
              <Sparkles className="w-4 h-4 relative z-10" />
            </span>
            <span className="font-display font-semibold text-xs sm:text-sm tracking-wide">
              Ask AI
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Expandable Chat Drawer */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="neuronex-chat-panel"
            initial={{ opacity: 0, y: 24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="fixed bottom-3 right-3 sm:bottom-5 sm:right-5 z-[90] w-[calc(100vw-24px)] sm:w-[410px] h-[min(600px,calc(100vh-32px))] rounded-2xl bg-[#070e22]/95 backdrop-blur-2xl border border-cyanx/35 shadow-[0_24px_80px_rgba(0,0,0,0.75),0_0_40px_rgba(0,229,255,0.16)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-white/10 bg-gradient-to-r from-electric/20 via-violetx/15 to-cyanx/10 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-electric via-violetx to-cyanx flex items-center justify-center shadow-[0_0_18px_rgba(0,229,255,0.45)] shrink-0">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-white truncate">
                    NEURONEX <span className="text-cyanx">AI Assistant</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-300 truncate">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        isGeminiLive ? 'bg-emerald-400' : 'bg-cyanx'
                      }`}
                    />
                    {isGeminiLive ? `Gemini Live • ${geminiCfg.model}` : 'Knowledge Agent • Ready'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSettingsOpen((v) => !v)}
                  title="Connect Gemini API Key"
                  className={`p-1.5 rounded-lg transition-colors ${
                    settingsOpen
                      ? 'bg-cyanx/20 text-cyanx'
                      : 'text-slate-400 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Settings className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  title="Clear chat"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  title="Close assistant"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Optional Gemini AI Live Settings Drawer */}
            <AnimatePresence initial={false}>
              {settingsOpen && (
                <motion.form
                  onSubmit={handleSaveSettings}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden border-b border-white/10 bg-[#050b1c]"
                >
                  <div className="p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center gap-2 text-cyanx font-semibold">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Optional: Connect Live Google Gemini AI</span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Default mode works instantly with zero setup. Paste a free key from{' '}
                      <a
                        href="https://aistudio.google.com/apikey"
                        target="_blank"
                        rel="noreferrer"
                        className="text-cyanx underline"
                      >
                        aistudio.google.com
                      </a>{' '}
                      for open-ended Gemini replies. Stored <strong>only in your browser</strong>.
                    </p>
                    <input
                      type="password"
                      value={keyDraft}
                      onChange={(e) => setKeyDraft(e.target.value)}
                      placeholder="AQ. ... (Google AI Studio API key)"
                      className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyanx/60"
                    />
                    <select
                      value={modelDraft}
                      onChange={(e) => setModelDraft(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0a132c] border border-white/15 text-xs text-white focus:outline-none focus:border-cyanx/60"
                    >
                      {GEMINI_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg bg-cyanx/20 hover:bg-cyanx/30 border border-cyanx/40 text-cyanx font-medium text-[11px] transition-colors"
                      >
                        Save Key
                      </button>
                      {isGeminiLive && (
                        <button
                          type="button"
                          onClick={handleDisconnectKey}
                          className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-300 font-medium text-[11px] transition-colors"
                        >
                          Disconnect
                        </button>
                      )}
                      {settingsSavedNote && (
                        <span className="text-[10px] text-emerald-300 ml-auto">
                          {settingsSavedNote}
                        </span>
                      )}
                    </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Messages Area */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-electric/30 to-cyanx/25 border border-cyanx/35 flex items-center justify-center shrink-0 mt-0.5">
                        {msg.mode === 'gemini_live' ? (
                          <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <Bot className="w-3.5 h-3.5 text-cyanx" />
                        )}
                      </div>
                    )}

                    <div
                      className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 ${
                        isUser
                          ? 'bg-gradient-to-br from-electric/85 to-violetx/80 text-white rounded-br-sm border border-white/15'
                          : 'bg-white/[0.05] text-slate-200 rounded-bl-sm border border-white/10'
                      }`}
                    >
                      {isUser ? (
                        <div className="text-[12.5px] leading-relaxed whitespace-pre-wrap">
                          {msg.text}
                        </div>
                      ) : (
                        <>
                          <FormattedMessage text={msg.text} />

                          {/* Navigation Action Chips */}
                          {msg.actions?.length > 0 && (
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {msg.actions.map((act) => (
                                <button
                                  key={act.to + act.label}
                                  type="button"
                                  onClick={() => {
                                    navigate(act.to);
                                    if (window.innerWidth < 640) setOpen(false);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyanx/10 hover:bg-cyanx/20 border border-cyanx/30 text-[11px] font-medium text-cyanx transition-colors"
                                >
                                  {act.label}
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Footer metadata & copy */}
                          <div className="mt-2 pt-1.5 border-t border-white/5 flex items-center justify-between gap-2 text-[9.5px] font-mono text-slate-400">
                            <span className="inline-flex items-center gap-1 truncate">
                              <Cpu className="w-2.5 h-2.5" />
                              {msg.mode === 'gemini_live'
                                ? `Gemini Live (${msg.modelLabel})`
                                : msg.modelLabel || 'Knowledge Agent'}
                            </span>
                            {msg.id !== 'welcome' && (
                              <button
                                type="button"
                                onClick={() => handleCopy(msg.id, msg.text)}
                                className="inline-flex items-center gap-1 hover:text-cyanx transition-colors shrink-0"
                              >
                                {copiedId === msg.id ? (
                                  <>
                                    <Check className="w-2.5 h-2.5 text-emerald-400" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-2.5 h-2.5" />
                                    Copy
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {isUser && (
                      <div className="w-7 h-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0 mt-0.5">
                        <User className="w-3.5 h-3.5 text-slate-200" />
                      </div>
                    )}
                  </motion.div>
                );
              })}

              {/* Typing Indicator */}
              {loading && (
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-electric/30 to-cyanx/25 border border-cyanx/35 flex items-center justify-center shrink-0">
                    <Sparkles className="w-3.5 h-3.5 text-cyanx animate-pulse" />
                  </div>
                  <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-white/[0.05] border border-white/10 flex items-center gap-1.5">
                    {[0, 1, 2].map((d) => (
                      <motion.span
                        key={d}
                        animate={{ y: [0, -4, 0], opacity: [0.4, 1, 0.4] }}
                        transition={{ duration: 0.75, repeat: Infinity, delay: d * 0.14 }}
                        className="w-1.5 h-1.5 rounded-full bg-cyanx"
                      />
                    ))}
                    <span className="text-[11px] font-mono text-slate-400 ml-1">
                      Thinking...
                    </span>
                  </div>
                </div>
              )}

              {/* Context-aware quick suggestion chips */}
              {!loading && (messages.length <= 1 || latestAssistantId) && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {(messages.find((m) => m.id === latestAssistantId)?.followUps?.length
                    ? messages.find((m) => m.id === latestAssistantId).followUps
                    : suggestions
                  ).map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleSend(chip)}
                      className="px-2.5 py-1.5 rounded-full text-[11px] text-slate-300 hover:text-cyanx bg-white/[0.04] hover:bg-cyanx/10 border border-white/10 hover:border-cyanx/35 transition-colors text-left"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}

              <div ref={endRef} />
            </div>

            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-3 border-t border-white/10 bg-[#050b1c]/90 shrink-0"
            >
              <div className="flex items-center gap-2 rounded-xl bg-white/[0.05] border border-white/15 focus-within:border-cyanx/60 px-2.5 py-1.5 transition-colors">
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask any doubt about deepfakes or scans..."
                  disabled={loading}
                  className="flex-1 bg-transparent text-xs sm:text-[13px] text-white placeholder:text-slate-500 focus:outline-none py-1 min-w-0"
                />
                {speechSupported && (
                  <button
                    type="button"
                    onClick={handleToggleVoice}
                    title={listening ? 'Stop voice input' : 'Voice input'}
                    className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                      listening
                        ? 'bg-rose-500/20 text-rose-300 animate-pulse'
                        : 'text-slate-400 hover:text-cyanx hover:bg-white/10'
                    }`}
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!input.trim() || loading}
                  aria-label="Send message"
                  className="p-2 rounded-lg bg-gradient-to-br from-electric to-cyanx text-white disabled:opacity-40 hover:brightness-110 transition-all shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="mt-1.5 text-[9.5px] font-mono text-slate-500 text-center">
                AI detection is probabilistic • Never share secrets in chat
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
