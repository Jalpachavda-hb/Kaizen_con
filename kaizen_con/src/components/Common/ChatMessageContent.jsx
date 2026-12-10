import React from 'react';
import './ChatMessageContent.css';

/**
 * Formats 24h/12h time strings like "10:00:00", "14:05:00", or "10:00" into "10:00 AM" / "2:05 PM".
 */
function formatDisplayTime(rawTime) {
  const cleaned = String(rawTime || '').trim();
  if (!cleaned) return '';

  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(AM|PM))?$/i);
  if (!match) return cleaned;

  const hours = parseInt(match[1], 10);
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
 * Splits prose into sentences without breaking on titles ("Dr.", "Prof.") or single-letter initials ("C.").
 */
function splitSentencesSafe(text) {
  const DOT_TOKEN = '\u0000';
  const protectedText = String(text || '')
    .replace(/\b(Dr|Prof|Mr|Mrs|Ms|St|Jr|Sr)\./gi, `$1${DOT_TOKEN}`)
    .replace(/\b([A-Z])\.(?=\s+[A-Z])/g, `$1${DOT_TOKEN}`);

  return protectedText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replaceAll(DOT_TOKEN, '.').trim())
    .filter(Boolean);
}

/**
 * Splits comma / "and" separated person names cleanly.
 */
function splitPeopleList(rawList) {
  return String(rawList || '')
    .replace(/\.$/, '')
    .split(/,\s*(?:and\s+)?|\s+and\s+/i)
    .map((name) => name.trim())
    .filter(Boolean);
}

/**
 * Title-cases role labels like "evidence moderator" -> "Evidence Moderator".
 */
function formatRoleLabel(label) {
  return String(label || '')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Detects single-session detailed narrative responses like:
 * "The session titled ... is scheduled for ... from ... to ... in ... at ...
 *  The evidence moderator for this session is ..., and the chairpersons are ...
 *  The scheduled presentations include ..., followed by a panel discussion ..."
 */
function parseSessionDetailNarrative(text) {
  if (!text || typeof text !== 'string') return null;

  const sentences = splitSentencesSafe(text);
  if (sentences.length === 0) return null;

  let sessionInfo = null;
  const roles = [];
  const presentations = [];
  let panelDiscussion = null;
  const extraNotes = [];

  sentences.forEach((sentence) => {
    // 1. Session metadata sentence
    if (!sessionInfo) {
      const metaMatch = sentence.match(
        /^(?:the\s+session(?:\s+titled)?\s+)?(.+?)\s+is\s+scheduled\s+(?:for|on)\s+(.+?)\s+from\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?)\s+(?:to|-|–)\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?)(?:\s+in\s+(?:the\s+)?([^,.]+?))?(?:\s+at\s+(?:the\s+)?(.+?))?\.?$/i
      );
      if (metaMatch) {
        sessionInfo = {
          title: metaMatch[1].trim(),
          date: metaMatch[2].trim(),
          startTime: formatDisplayTime(metaMatch[3]),
          endTime: formatDisplayTime(metaMatch[4]),
          hall: metaMatch[5] ? metaMatch[5].trim() : '',
          venue: metaMatch[6] ? metaMatch[6].trim().replace(/\.$/, '') : '',
        };
        return;
      }
    }

    // 2. Scheduled presentations sentence
    const presMatch = sentence.match(
      /^(?:the\s+)?(?:scheduled\s+)?(?:presentations|talks|lectures|topics)\s+(?:include|are)\s+([\s\S]+?)\.?$/i
    );
    if (presMatch) {
      let body = presMatch[1].trim();
      const followedMatch = body.match(/^(.*?),?\s+followed\s+by\s+(?:a\s+)?([\s\S]+)$/i);
      if (followedMatch) {
        body = followedMatch[1].trim();
        const rawFollow = followedMatch[2].trim().replace(/\.$/, '');
        const panelTopicMatch = rawFollow.match(/^panel\s+discussion\s+(?:on\s+)?([\s\S]+)$/i);
        if (panelTopicMatch) {
          panelDiscussion = {
            label: 'Panel Discussion',
            detail: panelTopicMatch[1].trim(),
          };
        } else {
          panelDiscussion = {
            label: 'Closing Session',
            detail: rawFollow.charAt(0).toUpperCase() + rawFollow.slice(1),
          };
        }
      }

      // Split comma-separated items, keeping segments without "by" attached to the next item
      const rawParts = body.split(/,\s*(?:and\s+)?/i).map((p) => p.trim()).filter(Boolean);
      const mergedParts = [];
      let buffer = '';
      rawParts.forEach((part) => {
        buffer = buffer ? `${buffer}, ${part}` : part;
        if (/\s+\bby\s+/i.test(buffer)) {
          mergedParts.push(buffer);
          buffer = '';
        }
      });
      if (buffer) mergedParts.push(buffer);

      mergedParts.forEach((item) => {
        const byMatch = item.match(/^([\s\S]+)\s+\bby\s+([\s\S]+)$/i);
        if (byMatch) {
          presentations.push({
            topic: byMatch[1].trim(),
            speaker: byMatch[2].trim(),
          });
        } else {
          presentations.push({ topic: item, speaker: '' });
        }
      });
      return;
    }

    // 3. Moderator / Chairpersons / Faculty roles sentence
    const roleClauses = sentence.split(
      /,?\s+and\s+(?=(?:the\s+)?(?:evidence\s+moderator|co-moderator|moderator|co-chairpersons?|chairpersons?|panelists?|conveners?|faculty)\b)/i
    );
    let matchedAnyRole = false;
    roleClauses.forEach((clause) => {
      const roleMatch = clause
        .trim()
        .match(
          /^(?:the\s+)?(evidence\s+moderator|co-moderator|moderator|co-chairpersons?|chairpersons?|panelists?|conveners?|faculty)\s+(?:for\s+this\s+session\s+)?(?:is|are|include)\s+([\s\S]+?)\.?$/i
        );
      if (roleMatch) {
        matchedAnyRole = true;
        roles.push({
          label: formatRoleLabel(roleMatch[1]),
          people: splitPeopleList(roleMatch[2]),
        });
      }
    });
    if (matchedAnyRole) return;

    extraNotes.push(sentence);
  });

  if (!sessionInfo && presentations.length === 0) return null;
  if (!sessionInfo && roles.length === 0 && presentations.length < 2) return null;

  return {
    sessionInfo,
    roles,
    presentations,
    panelDiscussion,
    extraNotes,
  };
}

/**
 * Detects multi-session schedule narrative lists like:
 * "On Friday, January 1, 2027, the sessions scheduled at Hyatt Regency, Ahmedabad include Title in Hall A from 10:00:00 to 11:15:00, ..."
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

    prefix = prefix
      .replace(/^[\s,;]+/, '')
      .replace(/^(?:and|&)\s+/i, '')
      .trim();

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
 * Renders structured session details, multi-session schedules, bullet/numbered lists,
 * and readable paragraphs inside chatbot message bubbles.
 */
export default function ChatMessageContent({ text, isUser = false }) {
  const rawText = String(text || '');

  if (isUser) {
    return <p className="kz-bubble-text">{rawText}</p>;
  }

  // 1. Multi-session schedule list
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

  // 2. Single-session detailed breakdown (title, schedule, roles, presentations, panel)
  const sessionDetail = parseSessionDetailNarrative(rawText);
  if (sessionDetail) {
    const { sessionInfo, roles, presentations, panelDiscussion, extraNotes } = sessionDetail;

    return (
      <div className="kz-chat-formatted kz-chat-detail-wrap">
        {sessionInfo && (
          <div className="kz-chat-detail-hero">
            <h4 className="kz-chat-detail-title">{sessionInfo.title}</h4>
            <div className="kz-chat-detail-pills">
              {sessionInfo.date && (
                <span className="kz-chat-detail-pill">📅 {sessionInfo.date}</span>
              )}
              {sessionInfo.startTime && (
                <span className="kz-chat-detail-pill kz-pill-time">
                  🕒 {sessionInfo.startTime} – {sessionInfo.endTime}
                </span>
              )}
              {(sessionInfo.hall || sessionInfo.venue) && (
                <span className="kz-chat-detail-pill">
                  📍 {[sessionInfo.hall, sessionInfo.venue].filter(Boolean).join(' · ')}
                </span>
              )}
            </div>
          </div>
        )}

        {roles.length > 0 && (
          <div className="kz-chat-roles-box">
            {roles.map((role, idx) => (
              <div key={idx} className="kz-chat-role-row">
                <span className="kz-chat-role-label">{role.label}</span>
                <div className="kz-chat-role-people">
                  {role.people.map((person, pIdx) => (
                    <span key={pIdx} className="kz-chat-person-chip">
                      {person}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {presentations.length > 0 && (
          <div className="kz-chat-pres-section">
            <div className="kz-chat-pres-header">
              <span className="kz-chat-pres-heading">Scheduled Presentations</span>
              <span className="kz-chat-schedule-count">
                {presentations.length} Talk{presentations.length > 1 ? 's' : ''}
              </span>
            </div>
            <ol className="kz-chat-pres-list">
              {presentations.map((pres, idx) => (
                <li key={idx} className="kz-chat-pres-item">
                  <span className="kz-chat-pres-num">{idx + 1}</span>
                  <div className="kz-chat-pres-body">
                    <div className="kz-chat-pres-topic">{pres.topic}</div>
                    {pres.speaker && (
                      <div className="kz-chat-pres-speaker">{pres.speaker}</div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}

        {panelDiscussion && (
          <div className="kz-chat-panel-box">
            <span className="kz-chat-panel-badge">{panelDiscussion.label}</span>
            <p className="kz-chat-panel-text">{panelDiscussion.detail}</p>
          </div>
        )}

        {extraNotes.map((note, idx) => (
          <p key={idx} className="kz-chat-paragraph">
            {renderInlineText(note)}
          </p>
        ))}
      </div>
    );
  }

  // 3. General multi-line / markdown formatting (paragraphs, bullets, numbered items)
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

  // If a single long unbroken paragraph has 3+ sentences, split into readable paragraphs
  if (blocks.length === 1 && blocks[0].type === 'p' && blocks[0].text.length > 260) {
    const sentences = splitSentencesSafe(blocks[0].text);
    if (sentences.length >= 3) {
      return (
        <div className="kz-chat-formatted">
          {sentences.map((s, idx) => (
            <p key={idx} className="kz-chat-paragraph">
              {renderInlineText(s)}
            </p>
          ))}
        </div>
      );
    }
  }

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
