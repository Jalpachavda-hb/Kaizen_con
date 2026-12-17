// Base API Configuration
// export const BASE_URL = 'http://192.168.29.201:8000';
// export const BASE_URL = 'https://34g3qd2p-8000.inc1.devtunnels.ms';
export const BASE_URL = 'https://api.kaizencon.in';
export const API_BASE_URL = `${BASE_URL}/api`;

// API Endpoints
export const API_ENDPOINTS = {
  SPEAKERS: `${API_BASE_URL}/speakers`,
  EXHIBITOR_COMPANY: `${API_BASE_URL}/exibutor_company`,

  SCHEDULES: `${API_BASE_URL}/schedules`,
  DELEGATES: `${API_BASE_URL}/delegates`,
  KNOWLEDGE_CHAT: `${API_BASE_URL}/knowledge/chat`,
  EMAIL_AGENT_CONTACTS: `${BASE_URL}/api/v1/email-agent/contacts`,
  BROCHURE_DOWNLOAD: `${API_BASE_URL}/brochure/download`,
  KNOWLEDGE_SYNC_DB: `${API_BASE_URL}/knowledge/sync-db`,
  CONTACT_US: `${API_BASE_URL}/contact_us`,
};
/**
 * Helper to get the full image URL from relative media paths
 * @param {string} imagePath - Relative path like "/uploads/speakers/..."
 * @returns {string} Full URL or placeholder if empty
 */
export const getImageUrl = (imagePath) => {
  if (!imagePath) return '';
  if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
    return imagePath;
  }
  return `${BASE_URL}${imagePath.startsWith('/') ? '' : '/'}${imagePath}`;
};

/**
 * Fetch speakers list from API
 * Endpoint: GET http://192.168.29.201:8000/api/speakers
 *
 * Expected Response Structure:
 * {
 *   code: 200,
 *   message: "Request successful",         
 *   results: [ ...speakerObjects ],
 *   isUser: true
 * }
 *
 * @returns {Promise<Array>} List of speaker objects from results array
 */
export const getSpeakers = async () => {
  try {
    const response = await fetch(API_ENDPOINTS.SPEAKERS, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch speakers. HTTP status: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error fetching speakers in getSpeakers:', error);
    throw error;
  }
};

/**
 * Fetch schedules / event sessions from API
 * Endpoint: GET http://192.168.29.201:8000/api/schedules
 *
 * Expected Response Structure:
 * {
 *   code: 200,
 *   message: "Request successful",
 *   results: [
 *     {
 *       id: 1,
 *       speaker_id: 2,
 *       category: "Cardiology",
 *       title: "Preventive Cardiology in Modern Practice",
 *       description: "Evidence-based approaches to cardiovascular risk reduction.",
 *       event_date: "2027-01-01",
 *       start_time: "09:00:00",
 *       end_time: "10:00:00",
 *       venue: "RK Hospital Conference Hall",
 *       room: "Hall A"
 *     },
 *     ...
 *   ],
 *   isUser: true
 * }
 *
 * @param {Object} [params] - Optional query parameters (e.g. { category, event_date, speaker_id })
 * @returns {Promise<Object>} API response containing results array of schedule items
 */
export const getSchedules = async (params = {}) => {
  try {
    let url = API_ENDPOINTS.SCHEDULES;

    if (params && Object.keys(params).length > 0) {
      const queryParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          queryParams.append(key, value);
        }
      });
      const queryString = queryParams.toString();
      if (queryString) {
        url = `${url}?${queryString}`;
      }
    }

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch schedules. HTTP status: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error fetching schedules in getSchedules:', error);
    throw error;
  }
};

/**
 * Fetch registered delegates list from API
 * Endpoint: GET /api/delegates
 *
 * @returns {Promise<Object>} API response containing results array of delegates
 */
export const getDelegates = async () => {
  try {
    const response = await fetch(API_ENDPOINTS.DELEGATES, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch delegates. HTTP status: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error fetching delegates in getDelegates:', error);
    throw error;
  }
};

/**
 * Call the KaizenCon AI Knowledge Chat API
 * Endpoint: POST https://kaizencondemo2027-1.onrender.com/api/knowledge/chat
 * Payload: { "question": string, "session_id": string | null }
 *
 * Conversation flow:
 *  - First question  → session_id: null
 *  - API responds with results[0].session_id
 *  - Next questions  → pass that session_id back so the AI keeps context
 *
 * @param {string} question - Question to ask the knowledge assistant
 * @param {string|null} [sessionId] - session_id returned by the previous answer (null for first question)
 * @returns {Promise<{ answer: string, session_id: string|null, sources: Array<{ document: string, page: number, section: string }> }>}
 */
export const askKnowledgeChat = async (question, sessionId = null) => {
  try {
    const response = await fetch(API_ENDPOINTS.KNOWLEDGE_CHAT, {
      method: 'POST',
      headers: {
        'Accept': '*/*',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        question: question || '',
        session_id: sessionId || null,
      }),
    });

    if (!response.ok) {
      throw new Error(`Chat API request failed with status: ${response.status}`);
    }

    const data = await response.json();

    // Extract answer, sources, sessions from various response shapes:
    // Shape 1 (Live API): { results: [ { answer: "...", sources?: [...] } ] }
    // Shape 2: { answer: "...", sources: [...] }
    // Shape 3: { results: { answer: "..." } }
    // Shape 4: { data: [ { answer: "..." } ] }
    let extractedAnswer = '';
    let extractedSources = [];
    let extractedSessions = [];

    if (Array.isArray(data?.results) && data.results.length > 0) {
      const firstResult = data.results[0];
      if (typeof firstResult === 'string') {
        extractedAnswer = firstResult;
      } else if (firstResult && typeof firstResult === 'object') {
        extractedAnswer = firstResult.answer || firstResult.text || firstResult.response || firstResult.content || '';
        extractedSources = Array.isArray(firstResult.sources) ? firstResult.sources : [];
        extractedSessions = Array.isArray(firstResult.sessions) ? firstResult.sessions : [];
      }
    } else if (data?.results && typeof data.results === 'object') {
      extractedAnswer = data.results.answer || data.results.text || data.results.response || '';
      extractedSources = Array.isArray(data.results.sources) ? data.results.sources : [];
      extractedSessions = Array.isArray(data.results.sessions) ? data.results.sessions : [];
    } else if (Array.isArray(data?.data) && data.data.length > 0) {
      const firstData = data.data[0];
      if (typeof firstData === 'string') {
        extractedAnswer = firstData;
      } else if (firstData && typeof firstData === 'object') {
        extractedAnswer = firstData.answer || firstData.text || firstData.response || '';
        extractedSources = Array.isArray(firstData.sources) ? firstData.sources : [];
        extractedSessions = Array.isArray(firstData.sessions) ? firstData.sessions : [];
      }
    }

    if (!extractedAnswer) {
      extractedAnswer = data?.answer || data?.text || data?.response || '';
    }

    if (extractedSources.length === 0 && Array.isArray(data?.sources)) {
      extractedSources = data.sources;
    }

    if (extractedSessions.length === 0 && Array.isArray(data?.sessions)) {
      extractedSessions = data.sessions;
    }

    const extractedSessionId =
      (Array.isArray(data?.results) && data.results[0]?.session_id) ||
      data?.results?.session_id ||
      data?.session_id ||
      sessionId ||
      null;

    return {
      ...data,
      answer: extractedAnswer,
      session_id: extractedSessionId,
      sources: extractedSources,
      sessions: extractedSessions,
    };
  } catch (error) {
    console.error('Error in askKnowledgeChat:', error);
    throw error;
  }
};

/**
 * Get Email Agent Contacts API
 * Supports page-number based pagination via pag_number and limit.
 *
 * @param {number} [page=1]
 * @param {number} [limit=100]
 * @returns {Promise<any[]>}
 */
export const getEmailAgentContacts = async (page = 1, limit = 100) => {
  try {
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Math.min(500, Number(limit) || 100));

    const url = `${API_ENDPOINTS.EMAIL_AGENT_CONTACTS}?pag_number=${encodeURIComponent(pageNum)}&limit=${encodeURIComponent(limitNum)}&offset=${encodeURIComponent(pageNum)}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMsg = data?.detail || data?.message || `Request failed with status ${response.status}`;
      throw new Error(typeof errorMsg === 'string' ? errorMsg : JSON.stringify(errorMsg));
    }

    let items = [];
    let totalCount = 0;

    if (Array.isArray(data)) {
      items = [...data];
      totalCount = typeof data.total_email_count === 'number'
        ? data.total_email_count
        : typeof data.count === 'number'
        ? data.count
        : typeof data.total === 'number'
        ? data.total
        : data.length;
    } else if (data && typeof data === 'object') {
      totalCount =
        typeof data.total_email_count === 'number'
          ? data.total_email_count
          : typeof data.total_count === 'number'
          ? data.total_count
          : typeof data.count === 'number'
          ? data.count
          : typeof data.total === 'number'
          ? data.total
          : 0;

      if (Array.isArray(data.results)) {
        items = [...data.results];
      } else if (Array.isArray(data.value)) {
        items = [...data.value];
      } else if (Array.isArray(data.data)) {
        items = [...data.data];
      } else if (Array.isArray(data.contacts)) {
        items = [...data.contacts];
      }

      if (!totalCount) {
        totalCount = items.length;
      }
    }

    items.count = totalCount;
    items.total = totalCount;
    items.total_email_count = totalCount;
    return items;
  } catch (error) {
    console.error('Error in getEmailAgentContacts API:', error);
    throw error;
  }
};

/**
 * Stop Contact API
 * Endpoint: POST {BASE_URL}/api/v1/email-agent/contacts/{contact_id}/stop
 *
 * @param {string} contactId
 * @returns {Promise<any>}
 */
export const stopContact = async (contactId) => {
  try {
    const url = `${API_ENDPOINTS.EMAIL_AGENT_CONTACTS}/${encodeURIComponent(contactId)}/stop`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
      },
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMsg = data?.detail || data?.message || `Failed to stop contact with status ${response.status}`;
      throw new Error(typeof errorMsg === 'string' ? errorMsg : JSON.stringify(errorMsg));
    }

    return data;
  } catch (error) {
    console.error('Error in stopContact API:', error);
    throw error;
  }
};

/**
 * Import Excel Contacts API
 * Endpoint: POST {BASE_URL}/api/v1/email-agent/contacts/import-excel
 * Accepts Excel file with columns: Email, Name, Type
 *
 * @param {File|Blob} file - Excel (.xlsx or .xls) file
 * @returns {Promise<any>} Response with { imported, invalid, duplicate_count, preview_only }
 */
export const importExcelContacts = async (file) => {
  try {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch(`${API_ENDPOINTS.EMAIL_AGENT_CONTACTS}/import-excel`, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
      },
      body: formData,
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMsg = data?.detail || data?.message || `Failed to import contacts with status ${response.status}`;
      throw new Error(typeof errorMsg === 'string' ? errorMsg : JSON.stringify(errorMsg));
    }

    return data;
  } catch (error) {
    console.error('Error in importExcelContacts API:', error);
    throw error;
  }
};

/**
 * Extract filename from Content-Disposition header
 */
export const extractFilenameFromDisposition = (disposition, fallback = 'Kaizencon_2027_Brochure.pdf') => {
  if (!disposition) return fallback;
  const starMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (starMatch && starMatch[1]) {
    try {
      return decodeURIComponent(starMatch[1].trim());
    } catch {
      return starMatch[1].trim();
    }
  }
  const match = disposition.match(/filename=["']?([^"';]+)["']?/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return fallback;
};

/**
 * Download Brochure API
 * Endpoint: GET /api/brochure/download
 * Fetches the binary PDF, creates a blob, and triggers browser file download.
 *
 * @returns {Promise<{ filename: string, size: number }>}
 */
export const downloadBrochure = async () => {
  try {
    const response = await fetch(API_ENDPOINTS.BROCHURE_DOWNLOAD, {
      method: 'GET',
    });

    if (response.status === 404) {
      const err = new Error('The conference brochure is currently being updated. Please check back shortly.');
      err.status = 404;
      throw err;
    }

    if (!response.ok) {
      const errData = await response.json().catch(() => null);
      const msg = errData?.detail || errData?.message || `Failed to download brochure (HTTP ${response.status})`;
      const err = new Error(msg);
      err.status = response.status;
      throw err;
    }

    const disposition = response.headers.get('content-disposition');
    const filename = extractFilenameFromDisposition(disposition, 'Kaizencon_2027_Brochure.pdf');
    const blob = await response.blob();
    const size = blob.size || Number(response.headers.get('content-length')) || 0;

    // Trigger browser file download
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1500);

    return { filename, size };
  } catch (error) {
    console.error('Error downloading brochure:', error);
    throw error;
  }
};

/**
 * Synchronize database with KAi Knowledge Base
 * Endpoint: POST /api/knowledge/sync-db
 *
 * @returns {Promise<{ code: number, message: string, results: Array<{ speakers: number, schedule: number, delegates: number }> }>}
 */
export const syncKnowledgeDb = async () => {
  try {
    const response = await fetch(API_ENDPOINTS.KNOWLEDGE_SYNC_DB, {
      method: 'POST',
      headers: {
        'Accept': '*/*',
      },
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMsg = data?.detail || data?.message || `Sync database failed with status ${response.status}`;
      throw new Error(typeof errorMsg === 'string' ? errorMsg : JSON.stringify(errorMsg));
    }

    return data;
  } catch (error) {
    console.error('Error in syncKnowledgeDb API:', error);
    throw error;
  }
};

/**
 * Fetch exhibitor companies list (or single exhibitor by ID) from API
 * Endpoint: GET /api/exibutor_company
 *
 * @param {number|string} [id] - Optional exhibitor company ID
 * @returns {Promise<Object>} API response containing results array of exhibitor companies
 */
export const getExhibitorCompanies = async (id) => {
  try {
    const url =
      id !== undefined && id !== null && id !== ''
        ? `${API_ENDPOINTS.EXHIBITOR_COMPANY}?id=${encodeURIComponent(id)}`
        : API_ENDPOINTS.EXHIBITOR_COMPANY;

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(data?.detail || data?.message || `Failed to fetch exhibitors. HTTP status: ${response.status}`);
    }

    return data;
  } catch (error) {
    console.error('Error fetching exhibitors in getExhibitorCompanies:', error);
    throw error;
  }
};

/**
 * Email the website's contact form to the organising committee
 * Endpoint: POST /api/contact_us
 *
 * Throws with a user-readable message when the API rejects the request.
 *
 * @param {{ firstName: string, lastName?: string, email: string, phone?: string, affiliation?: string, message: string, agreed?: boolean }} form
 * @returns {Promise<{ code: number, message: string, results: Array<Object> }>}
 */
export const sendContactMessage = async (form) => {
  // Optional fields must be null (not '') or the API's validation rejects them
  const optional = (value) => value?.trim() || null;

  try {
    const response = await fetch(API_ENDPOINTS.CONTACT_US, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        first_name: form.firstName.trim(),
        last_name: optional(form.lastName),
        email: form.email.trim().toLowerCase(),
        phone: optional(form.phone),
        institution: optional(form.affiliation),
        message: form.message.trim(),
        consent: Boolean(form.agreed),
      }),
    });

    const data = await response.json().catch(() => null);

    // The API can also report a failure through `code` in the response body
    if (!response.ok || (typeof data?.code === 'number' && data.code >= 400)) {
      if (response.status === 422 || data?.code === 422) {
        throw new Error('Please check your details (email and phone number) and try again.');
      }
      throw new Error('Sorry, your message could not be sent. Please try again in a few minutes.');
    }

    return data;
  } catch (error) {
    console.error('Error in sendContactMessage API:', error);
    if (error instanceof TypeError) {
      throw new Error('Could not reach the server. Please check your internet connection and try again.', { cause: error });
    }
    throw error;
  }
};

export default {
  BASE_URL,
  API_BASE_URL,
  API_ENDPOINTS,
  getImageUrl,
  getSpeakers,
  getExhibitorCompanies,
  getSchedules,
  getDelegates,
  askKnowledgeChat,
  getEmailAgentContacts,
  stopContact,
  importExcelContacts,
  downloadBrochure,
  extractFilenameFromDisposition,
  syncKnowledgeDb,
  sendContactMessage,
};
