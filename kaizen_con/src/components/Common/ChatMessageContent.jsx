import React from 'react';
import './ChatMessageContent.css';

/**
 * Formats 24h/12h time strings like "10:00:00" or "14:05:00" into "10:00 AM" / "2:05 PM".
 */
function formatDisplayTime(rawTime) {
  const cleaned = String(rawTime || '').trim();
  if (!cleaned) return '';

  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(AM|PM))?$/i);
  if (!match) return cleaned;

  let hours = parseInt(match[1], 10);
  const minutes = match[2];
  const explicitPeriod = match[3] ? match[3].toUpperCase() : '';

  if (explicitPeriod) {
    const h12 = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
    return `${h12}:${minutes} ${explicitPeriod}`;
  }

  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${minutes} ${period}`;
}

/**
 * Detects inline schedule narratives like:
 * "On Friday, January 1, 2027, the sessions scheduled at Hyatt Regency, Ahmedabad include Title in Hall A from 10:00:00 to 11:15:00, ..."
 * and parses them into a clean header + structured session items.
 */
function parseScheduleNarrative(text) {
  if (!text || typeof text !== 'string') return null;

  const timeRangeRegex =
    /\bfrom\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?)\s+(?:to|-|–)\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?)/gi;

  const matches = [...text.matchAll(timeRangeRegex)];
  if (matches.length < 2) return null;

  let intro = '';
  const items = [];
  let cursor = 0;

  matches.forEach((m, index) => {
    const matchStart = m.index;
    const matchEnd = matchStart + m[0].length;
    let prefix = text.slice(cursor, matchStart);
    cursor = matchEnd;

    if (index === 0) {
      // Split intro sentence before the first session
      const introMatch = prefix.match(
        /^(.*?\b(?:include|includes|are|featuring|schedule\s*:|sessions\s*:))\s+([\s\S]+)$/i
      );
      if (introMatch) {
        intro = introMatch[1]
          .trim()
          .replace(/\s+\b(?:include|includes|are|featuring)$/i, '')
          .replace(/:\s*$/, '')
          .trim();
        prefix = introMatch[2];
      } else {
        const colonIdx = prefix.lastIndexOf(':');
        if (colonIdx !== -1 && colonIdx < prefix.length - 1) {
          intro = prefix.slice(0, colonIdx + 1).trim();
          prefix = prefix.slice(colonIdx + 1);
        }
      }
    }

    // Clean leading separators between comma-separated clauses
    prefix = prefix
      .replace(/^[\s,;]+/, '')
      .replace(/^(?:and|&)\s+/i, '')
      .trim();

    // Extract trailing "in [the] <Hall/Venue>" if present
    let title = prefix;
    let venue = '';
    const venueMatch = prefix.match(/^(.*)\s+\b(?:in|at)\s+(?:the\s+)?([^,;]+)$/i);
    if (venueMatch && venueMatch[1].trim()) {
      title = venueMatch[1].trim();
      venue = venueMatch[2].trim();
    }

    items.push({
      title,
      venue,
      startTime: formatDisplayTime(m[1]),
      endTime: formatDisplayTime(m[2]),
    });
  });

  const trailing = text.slice(cursor).replace(/^[\s.,;]+/, '').trim();

  if (items.length < 2) return null;
  return { intro, items, trailing };
}

/**
 * Renders inline bold (**text**) without exposing raw markdown asterisks.
 */
function renderInlineText(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * Renders structured paragraphs, bullet lists, numbered lists, and session schedules
 * inside chatbot message bubbles.
 */
export default function ChatMessageContent({ text, isUser = false }) {
  const rawText = String(text || '');

  if (isUser) {
    return <p className="kz-bubble-text">{rawText}</p>;
  }

  // 1. Check for inline schedule list narrative
  const scheduleData = parseScheduleNarrative(rawText);
  if (scheduleData) {
    return (
      <div className="kz-chat-formatted">
        {scheduleData.intro && (
          <div className="kz-chat-schedule-header">
            <p className="kz-chat-schedule-intro">{scheduleData.intro}</p>
            <span className="kz-chat-schedule-count">
              {scheduleData.items.length} Sessions
            </span>
          </div>
        )}

        <div className="kz-chat-schedule-list" role="list">
          {scheduleData.items.map((item, idx) => (
            <div key={idx} className="kz-chat-schedule-item" role="listitem">
              <div className="kz-chat-schedule-meta">
                <span className="kz-chat-schedule-time">
                  {item.startTime} – {item.endTime}
                </span>
                {item.venue && (
                  <span className="kz-chat-schedule-venue">{item.venue}</span>
                )}
              </div>
              <div className="kz-chat-schedule-title">{item.title}</div>
            </div>
          ))}
        </div>

        {scheduleData.trailing && (
          <p className="kz-chat-paragraph">{renderInlineText(scheduleData.trailing)}</p>
        )}
      </div>
    );
  }

  // 2. General multi-line / markdown formatting (paragraphs, bullets, numbered items)
  const lines = rawText.split(/\r?\n/);
  const blocks = [];
  let currentList = null;

  const flushList = () => {
    if (currentList) {
      blocks.push(currentList);
      currentList = null;
    }
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      return;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    const numberedMatch = line.match(/^(\d+)[.)]\s+(.+)$/);

    if (bulletMatch) {
      if (!currentList || currentList.type !== 'ul') {
        flushList();
        currentList = { type: 'ul', items: [] };
      }
      currentList.items.push(bulletMatch[1]);
    } else if (numberedMatch) {
      if (!currentList || currentList.type !== 'ol') {
        flushList();
        currentList = { type: 'ol', items: [] };
      }
      currentList.items.push(numberedMatch[2]);
    } else {
      flushList();
      blocks.push({ type: 'p', text: line });
    }
  });
  flushList();

  if (blocks.length === 0) {
    return <p className="kz-bubble-text">{rawText}</p>;
  }

  if (blocks.length === 1 && blocks[0].type === 'p') {
    return <p className="kz-bubble-text">{renderInlineText(blocks[0].text)}</p>;
  }

  return (
    <div className="kz-chat-formatted">
      {blocks.map((block, idx) => {
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="kz-chat-list">
              {block.items.map((item, i) => (
                <li key={i}>{renderInlineText(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={idx} className="kz-chat-list kz-chat-list-ordered">
              {block.items.map((item, i) => (
                <li key={i}>{renderInlineText(item)}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="kz-chat-paragraph">
            {renderInlineText(block.text)}
          </p>
        );
      })}
    </div>
  );
}
