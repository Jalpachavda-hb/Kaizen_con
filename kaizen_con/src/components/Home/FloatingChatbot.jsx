import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic } from 'lucide-react';
import './FloatingChatbot.css';
import chatbotImg from '../../assets/home/chatbot.png';
import { askKnowledgeChat } from '../../Apipath';
import useVoiceToText from '../../hooks/useVoiceToText';
import ChatMessageContent from '../Common/ChatMessageContent';

export default function FloatingChatbot() {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [showGreeting, setShowGreeting] = useState(true);
  const [messages, setMessages] = useState([
    {
      sender: 'bot',
      text: 'Hello! I am the KAIZENCON 2027 AI Assistant. How can I help you today with the scientific programme, faculty, or registration?',
      sources: []
    }
  ]);
  const [inputMsg, setInputMsg] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef(null);
  // KAI conversation session: null for the first question, then the session_id returned by the API
  const chatSessionIdRef = useRef(null);

  const askKai = async (question) => {
    const data = await askKnowledgeChat(question, chatSessionIdRef.current);
    if (data?.session_id) {
      chatSessionIdRef.current = data.session_id;
    }
    return data;
  };

  // Hook for voice-to-text recognition
  const {
    isSpeechSupported,
    voiceState,
    voiceError,
    toggleListening,
    abortListening,
    stopListening,
    clearError,
  } = useVoiceToText({
    lang: 'en-IN',
    onTranscriptChange: (text) => setInputMsg(text),
  });

  // Auto scroll to bottom of chat
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isTyping]);

  // Cleanly abort / release microphone when chat modal is closed
  useEffect(() => {
    if (!isOpen) {
      abortListening();
    }
  }, [isOpen, abortListening]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!inputMsg.trim() || isTyping) return;

    // If microphone is active when sending, stop recording session
    if (voiceState === 'listening') {
      stopListening();
    }

    const userText = inputMsg.trim();
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    setMessages((prev) => [...prev, { sender: 'user', text: userText, time: timeStr }]);
    setInputMsg('');
    setIsTyping(true);

    try {
      const data = await askKai(userText);
      const reply =
        data?.answer ||
        (Array.isArray(data?.results) && (data.results[0]?.answer || data.results[0]?.text || data.results[0]?.response)) ||
        data?.result?.answer ||
        "I couldn't find this information in the available knowledge base.";
      const sources = Array.isArray(data?.sources)
        ? data.sources
        : (Array.isArray(data?.results?.[0]?.sources) ? data.results[0].sources : []);

      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: reply,
          sources: sources,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } catch (error) {
      console.error('Error fetching chatbot response:', error);
      setMessages((prev) => [
        ...prev,
        {
          sender: 'bot',
          text: "I'm having trouble connecting to the conference intelligence assistant right now. Please try again shortly.",
          sources: [],
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setIsTyping(false);
    }
  };


  return (
    <div className="kz-floating-chatbot-root">
      {/* Greeting Speech Bubble next to Mascot Button */}
      {!isOpen && showGreeting && (
        <div
          className="kz-floating-greeting"
          role="button"
          tabIndex={0}
          onClick={() => setIsOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsOpen(true);
            }
          }}
          aria-label="Hey there! How can we help you? Click to open chat"
        >
          <button
            type="button"
            className="kz-floating-greeting-close"
            onClick={(e) => {
              e.stopPropagation();
              setShowGreeting(false);
            }}
            aria-label="Dismiss greeting"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
          <div className="kz-floating-greeting-title">Hey there!</div>
          <div className="kz-floating-greeting-sub">How can we help you?</div>
        </div>
      )}

      {/* Floating Circular Launcher Button (80 by 80) */}
      <button
        type="button"
        className={`kz-floating-chatbot-btn ${isOpen ? 'is-active' : ''}`}
        onClick={() => setIsOpen(!isOpen)}
        aria-label={isOpen ? 'Close AI Chatbot' : 'Open KAIZENCON AI Chatbot'}
        title="KAIZENCON AI Assistant"
      >
        {/* Mascot Image (80 by 80) with Close Overlay on Active */}
        <div className="kz-floating-btn-content">
          <img
            src={chatbotImg}
            alt="KaizenCon AI Chatbot"
            className="kz-floating-bot-img"
            width="80"
            height="80"
          />
          {isOpen && (
            <div className="kz-floating-close-overlay" aria-label="Close Chat">
              <svg
                className="kz-floating-icon kz-icon-close"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </div>
          )}
        </div>
      </button>

      {/* Floating Chat Modal Window */}
      {isOpen && (
        <div className="kz-floating-chat-modal" role="dialog" aria-label="KAIZENCON AI Assistant Window">
          {/* Header in Dark Theme Gradient */}
          <div className="kz-floating-modal-header">
            <div className="kz-floating-header-info">
              <div className="kz-floating-header-avatar" aria-hidden="true">
                <img
                  src={chatbotImg}
                  alt="KAIZENCON AI"
                  className="kz-floating-header-avatar-img"
                />
              </div>
              <div className="kz-floating-header-text">
                <h4 className="kz-floating-header-title">KAI</h4>
                <span className="kz-floating-header-sub">
                  <span className="kz-online-mini-dot" /> Conference Assistant · Online
                </span>
              </div>
            </div>

            <button
              type="button"
              className="kz-floating-close-btn"
              onClick={() => setIsOpen(false)}
              aria-label="Close chat window"
            >
              ✕
            </button>
          </div>

          {/* Conversation Feed */}
          <div className="kz-floating-modal-body">
            {messages.map((m, i) => (
              <div key={i} className={`kz-floating-msg-row kz-msg-${m.sender}`}>
                {m.sender === 'bot' && (
                  <div className="kz-bot-mini-avatar" aria-hidden="true">
                    <img
                      src={chatbotImg}
                      alt="AI"
                      className="kz-bot-mini-avatar-img"
                    />
                  </div>
                )}
                <div className="kz-floating-bubble">
                  <ChatMessageContent text={m.text} isUser={m.sender === 'user'} />
                  {m.sources && m.sources.length > 0 && (
                    <div className="kz-floating-sources">
                      <span className="kz-sources-label">Sources:</span>
                      {m.sources.map((src, sIdx) => (
                        <span key={sIdx} className="kz-source-tag">
                          {src.document || 'Doc'}
                          {src.section ? ` · ${src.section}` : ''}
                          {src.page !== undefined && src.page !== null ? ` (p. ${src.page})` : ''}
                        </span>
                      ))}
                    </div>
                  )}
                  {m.time && <span className="kz-bubble-time">{m.time}</span>}
                </div>
              </div>
            ))}

            {isTyping && (
              <div className="kz-floating-msg-row kz-msg-bot">
                <div className="kz-bot-mini-avatar" aria-hidden="true">
                  <img
                    src={chatbotImg}
                    alt="AI"
                    className="kz-bot-mini-avatar-img"
                  />
                </div>
                <div className="kz-floating-bubble kz-typing-bubble">
                  <span className="kz-typing-dot" />
                  <span className="kz-typing-dot" />
                  <span className="kz-typing-dot" />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompts & Router Navigation Chips */}
          <div className="kz-floating-quick-chips">
            <button type="button" onClick={() => { navigate('/programme'); setIsOpen(false); }}>
              📅 Programme
            </button>
            <button type="button" onClick={() => { navigate('/contact'); setIsOpen(false); }}>
              ✉️ Contact Us
            </button>
            <button type="button" onClick={() => { navigate('/faculty'); setIsOpen(false); }}>
              🎙️ Faculty
            </button>
          </div>

          {/* Voice Status Indicator Bar (Listening / Processing / Error) */}
          {voiceState === 'listening' && (
            <div className="kz-voice-status-bar kz-voice-listening" role="status" aria-live="polite">
              <div className="kz-voice-status-left">
                <span className="kz-voice-pulse-dot" />
                <span className="kz-voice-status-label">Listening... Speak now</span>
                <div className="kz-voice-eq-bars" aria-hidden="true">
                  <span /><span /><span /><span />
                </div>
              </div>
              <button
                type="button"
                className="kz-voice-done-btn"
                onClick={stopListening}
                title="Finish speaking"
              >
                Done
              </button>
            </div>
          )}

          {voiceState === 'processing' && (
            <div className="kz-voice-status-bar kz-voice-processing" role="status" aria-live="polite">
              <span className="kz-voice-spinner" />
              <span className="kz-voice-status-label">Processing speech...</span>
            </div>
          )}

          {voiceState === 'error' && voiceError && (
            <div className="kz-voice-status-bar kz-voice-error-bar" role="alert">
              <span className="kz-voice-error-text">{voiceError}</span>
              <div className="kz-voice-error-actions">
                <button
                  type="button"
                  className="kz-voice-retry-btn"
                  onClick={() => toggleListening(inputMsg)}
                >
                  Retry
                </button>
                <button
                  type="button"
                  className="kz-voice-dismiss-btn"
                  onClick={clearError}
                  aria-label="Dismiss error"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* Chat Input Bar */}
          <form className="kz-floating-modal-footer" onSubmit={handleSendMessage}>
            <input
              type="text"
              placeholder="Ask about sessions, faculty, venue..."
              value={inputMsg}
              onChange={(e) => setInputMsg(e.target.value)}
              className="kz-floating-input"
              autoFocus
            />

            {/* Microphone Voice Input Button */}
            <button
              type="button"
              className={`kz-floating-mic-btn kz-mic-${voiceState}`}
              onClick={() => toggleListening(inputMsg)}
              disabled={isTyping}
              title={
                !isSpeechSupported
                  ? 'Voice recognition is not supported in this browser (Chrome / Edge recommended)'
                  : voiceState === 'listening'
                  ? 'Stop recording (Listening...)'
                  : voiceState === 'processing'
                  ? 'Processing speech...'
                  : 'Speak to KAI'
              }
              aria-label={
                voiceState === 'listening'
                  ? 'Stop recording voice'
                  : 'Speak to KAI with voice'
              }
            >
              <Mic className="kz-mic-icon" size={18} />
            </button>

            {/* Send Button */}
            <button
              type="submit"
              className="kz-floating-send-btn"
              disabled={!inputMsg.trim() || isTyping}
              aria-label="Send message"
            >
              <svg viewBox="0 0 24 24" fill="currentColor">
                <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
              </svg>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
