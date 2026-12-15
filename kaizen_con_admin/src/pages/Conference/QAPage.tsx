import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useSearchParams } from "react-router";
import PageMeta from "../../components/common/PageMeta";
import { AdminPageContainer } from "../../components/common/AdminPageContainer";
import { TablePagination } from "../../components/common/TablePagination";
import { useToast } from "../../context/ToastContext";
import {
  QA_DEFAULT_SESSION_ID,
  approveQuestionApi,
  rejectQuestionApi,
  answerQuestionApi,
  formatAnswerApi,
  getSessionQuestions,
  getLiveSessions,
  getQaWsUrl,
  transcribeClinicalAudio,
} from "../../api/ApiPath";
import { MicrophoneIcon, StopIcon } from "../../icons/conferenceIcons";

export interface LiveQuestionItem {
  id: string;
  session_id?: string;
  text: string;
  author_name?: string | null;
  status: "pending" | "approved" | "rejected" | "selected" | "answered" | string;
  category?: string | null;
  ai_summary?: string | null;
  answer?: string | null;
  answered_at?: string | null;
  vote_count: number;
  created_at: string;
}

export interface LiveSessionInfo {
  id: string;
  title: string;
  speaker_name?: string;
  join_code?: string;
  status?: string;
  created_at?: string;
}

const isRealSessionId = (id?: string | null) =>
  Boolean(id) && id !== QA_DEFAULT_SESSION_ID;

/** Read one question from REST or WebSocket data. Ids are always strings. */
const normalizeQuestion = (q: any, fallback?: LiveQuestionItem): LiveQuestionItem | null => {
  if (!q || typeof q !== "object") return null;
  const rawId = q.id ?? q.question_id ?? fallback?.id;
  if (rawId === undefined || rawId === null || rawId === "") return null;
  const votes = q.vote_count ?? q.votes ?? q.upvotes;
  return {
    id: String(rawId),
    session_id: q.session_id ?? fallback?.session_id,
    text: q.text ?? q.question ?? q.body ?? fallback?.text ?? "",
    author_name: q.author_name ?? q.delegate_name ?? q.name ?? fallback?.author_name ?? null,
    status: String(q.status ?? fallback?.status ?? "pending").toLowerCase(),
    category: q.category ?? fallback?.category ?? null,
    ai_summary: q.ai_summary ?? fallback?.ai_summary ?? null,
    answer: q.answer !== undefined ? q.answer : fallback?.answer ?? null,
    answered_at: q.answered_at !== undefined ? q.answered_at : fallback?.answered_at ?? null,
    vote_count: votes !== undefined && votes !== null ? Number(votes) || 0 : fallback?.vote_count ?? 0,
    created_at: q.created_at ?? fallback?.created_at ?? new Date().toISOString(),
  };
};

const normalizeList = (list: any[]): LiveQuestionItem[] =>
  list.map((q) => normalizeQuestion(q)).filter(Boolean) as LiveQuestionItem[];

/** Insert or merge. Fields missing from a partial event keep their current value. */
const upsertQuestion = (prev: LiveQuestionItem[], raw: any, patch?: Partial<LiveQuestionItem>) => {
  const id = String(raw?.id ?? raw?.question_id ?? "");
  if (!id) return prev;
  const idx = prev.findIndex((q) => q.id === id);
  const merged = normalizeQuestion({ ...raw, ...patch }, idx >= 0 ? prev[idx] : undefined);
  if (!merged) return prev;
  if (idx === -1) return [merged, ...prev];
  const next = prev.slice();
  next[idx] = merged;
  return next;
};

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 15000;
/** How often the list is re-loaded from the server while the tab is visible (same as Polls). */
const LIVE_SYNC_INTERVAL_MS = 3000;
const ANSWER_MAX_LENGTH = 5000;

const extractTranscribedText = (res: any): string => {
  if (typeof res === "string") return res.trim();
  if (!res || typeof res !== "object") return "";
  const candidates = [
    res.text,
    res.transcript,
    res.transcription,
    res.answer,
    res.result,
    res?.data?.text,
    res?.data?.transcript,
    res?.data?.transcription,
    res?.results?.text,
    res?.results?.transcript,
  ];
  for (const val of candidates) {
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return "";
};

const pickRecorderMimeType = (): { mimeType: string; ext: string } => {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return { mimeType: "", ext: "webm" };
  }
  const options = [
    { mimeType: "audio/webm;codecs=opus", ext: "webm" },
    { mimeType: "audio/webm", ext: "webm" },
    { mimeType: "audio/mp4", ext: "m4a" },
    { mimeType: "audio/ogg;codecs=opus", ext: "ogg" },
    { mimeType: "audio/ogg", ext: "ogg" },
  ];
  return options.find((opt) => MediaRecorder.isTypeSupported(opt.mimeType)) ?? { mimeType: "", ext: "webm" };
};

const formatRecordingSeconds = (totalSeconds: number) => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

export default function QAPage() {
  const { success, error: toastError, info } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  // Ignore the placeholder UUID. A real id comes from the URL or from GET /api/sessions.
  const paramSessionId = searchParams.get("session_id") || "";
  const [activeSessionId, setActiveSessionId] = useState<string>(
    isRealSessionId(paramSessionId) ? paramSessionId : ""
  );
  const [availableSessions, setAvailableSessions] = useState<LiveSessionInfo[]>([]);

  // Sync state if URL search param changes
  useEffect(() => {
    const urlSid = searchParams.get("session_id");
    if (isRealSessionId(urlSid) && urlSid !== activeSessionId) {
      setActiveSessionId(urlSid as string);
    }
  }, [searchParams, activeSessionId]);

  // Fetch available sessions and select a real id (live session first).
  useEffect(() => {
    let cancelled = false;
    getLiveSessions()
      .then((data: any) => {
        if (cancelled || !Array.isArray(data)) return;
        const sessions: LiveSessionInfo[] = data
          .map((s: any) => ({
            ...s,
            id: String(s?.id || s?.session_id || ""),
            title: s?.title || "Untitled session",
            status: s?.status,
            join_code: s?.join_code,
            speaker_name: s?.speaker_name,
          }))
          .filter((s: LiveSessionInfo) => isRealSessionId(s.id));
        setAvailableSessions(sessions);

        const urlSid = searchParams.get("session_id") || "";
        const urlIsListed = sessions.some((s) => s.id === urlSid);
        const keepUrl = isRealSessionId(urlSid) && (urlIsListed || sessions.length === 0);
        const live = sessions.find((s) => String(s.status || "").toLowerCase() === "live");
        const nextId = keepUrl ? urlSid : live?.id || sessions[0]?.id || "";

        if (nextId) {
          setActiveSessionId(nextId);
          if (nextId !== urlSid) {
            setSearchParams({ session_id: nextId }, { replace: true });
          }
        }
      })
      .catch((err: any) => console.warn("Could not load sessions list in QAPage:", err));
    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams]);

  // Live WebSocket & State
  const [questions, setQuestions] = useState<LiveQuestionItem[]>([]);
  const [sessionInfo, setSessionInfo] = useState<LiveSessionInfo | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<"connecting" | "connected" | "disconnected">("connecting");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Actions Loading State
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Fullscreen Presenter Mode
  const [isPresenterMode, setIsPresenterMode] = useState(false);

  // Answer Modal & Voice Transcription State
  const [viewingAnswerQuestion, setViewingAnswerQuestion] = useState<LiveQuestionItem | null>(null);
  const [answeringQuestion, setAnsweringQuestion] = useState<LiveQuestionItem | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [isSavingAnswer, setIsSavingAnswer] = useState(false);
  const [isRecordingAnswer, setIsRecordingAnswer] = useState(false);
  const [recordingAnswerSeconds, setRecordingAnswerSeconds] = useState(0);
  const [isTranscribingAnswer, setIsTranscribingAnswer] = useState(false);
  const [answerMicError, setAnswerMicError] = useState<string | null>(null);
  const [isFormattingAnswer, setIsFormattingAnswer] = useState(false);
  /** Text as it was before the last AI format, so it can be restored. */
  const [preFormatAnswer, setPreFormatAnswer] = useState<string | null>(null);
  /** Bumped when the modal opens/closes so a late format response is ignored. */
  const formatRequestRef = useRef(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const discardRecordingRef = useRef<boolean>(false);

  // WebSocket refs
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const sessionIdRef = useRef(activeSessionId);
  const infoRef = useRef(info);
  infoRef.current = info;

  // Load the full list over REST. Runs on session change and after every (re)connect,
  // so anything missed while the socket was down shows up.
  const refreshInFlightRef = useRef(false);
  const refreshQuestions = useCallback((sid: string) => {
    if (!isRealSessionId(sid) || refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    getSessionQuestions(sid)
      .then((list: any) => {
        if (sessionIdRef.current !== sid || !Array.isArray(list)) return;
        setQuestions(normalizeList(list));
      })
      .catch((err: any) => console.warn("Could not load session questions:", err))
      .finally(() => {
        refreshInFlightRef.current = false;
      });
  }, []);

  // Debounced REST reload. Every socket event schedules one, so the table always
  // matches the server even if an event's shape is not one we parse locally.
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleSync = useCallback(() => {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      syncTimerRef.current = null;
      refreshQuestions(sessionIdRef.current);
    }, 400);
  }, [refreshQuestions]);

  useEffect(
    () => () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    },
    []
  );

  const handleSocketMessage = useCallback((raw: string) => {
    if (import.meta.env.DEV) console.debug("[Q&A WS]", raw);

    let data: any;
    try {
      data = JSON.parse(raw);
    } catch {
      const text = String(raw || "").trim().toLowerCase();
      if (text && text !== "ping" && text !== "pong") scheduleSync();
      return;
    }
    if (!data || typeof data !== "object") return;

    // Bare array = full snapshot
    if (Array.isArray(data)) {
      setQuestions(normalizeList(data));
      return;
    }

    const type = String(data.type || data.event || data.action || "").toLowerCase();
    if (type === "ping" || type === "pong" || type === "heartbeat") return;

    // Snapshot (initial "connected" message or any message carrying the full list)
    if (data.session && typeof data.session === "object") setSessionInfo(data.session);
    const snapshot = data.questions ?? data.data?.questions ?? data.payload?.questions;
    if (Array.isArray(snapshot)) {
      setQuestions(normalizeList(snapshot));
      return;
    }
    if (type === "connected" || type === "subscribed") return;

    // Find the question object in any of the shapes the server may send
    const payload = data.question ?? data.data ?? data.payload ?? null;
    const qObj: any =
      payload && typeof payload === "object" && !Array.isArray(payload)
        ? payload
        : data.text !== undefined || data.question_id !== undefined || data.id !== undefined
        ? data
        : null;
    const id = qObj ? qObj.id ?? qObj.question_id ?? data.question_id : undefined;

    if (id !== undefined && id !== null && id !== "") {
      const sid = String(id);
      if (type.includes("delete") || type.includes("remove")) {
        setQuestions((prev) => prev.filter((q) => q.id !== sid));
      } else {
        const base: any = { ...qObj, id: sid };
        delete base.type;
        delete base.event;
        if (typeof base.question === "object") delete base.question;

        const patch: Partial<LiveQuestionItem> = {};
        if (type.includes("approve")) patch.status = "approved";
        else if (type.includes("reject")) patch.status = "rejected";
        const votes = base.vote_count ?? base.votes ?? data.vote_count ?? data.votes;
        if (votes !== undefined && votes !== null) patch.vote_count = Number(votes) || 0;

        const hasText = Boolean(base.text || (typeof base.question === "string" && base.question));
        const isNew =
          type.includes("creat") || type.includes("new") || type.includes("submit") || type.includes("add");

        setQuestions((prev) => {
          const exists = prev.some((q) => q.id === sid);
          // An update for a question we don't have yet and no text to show: wait for the REST sync
          if (!exists && !hasText) return prev;
          return upsertQuestion(prev, base, patch);
        });

        if (isNew) {
          infoRef.current(`New live question from ${base.author_name || base.delegate_name || "Delegate"}`);
        }
      }
    }

    // Always reconcile with the server shortly after any event
    scheduleSync();
  }, [scheduleSync]);

  const clearReconnectTimer = () => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
  };

  const closeSocket = () => {
    const ws = wsRef.current;
    wsRef.current = null; // set first so the old socket's handlers see they are stale
    if (ws) {
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
  };

  // Connect to WebSocket (auto-reconnects with backoff)
  const connectWebSocket = useCallback(() => {
    clearReconnectTimer();
    closeSocket();

    const sid = sessionIdRef.current;
    if (!isRealSessionId(sid)) {
      setConnectionStatus("disconnected");
      return;
    }

    setConnectionStatus("connecting");

    let ws: WebSocket;
    try {
      ws = new WebSocket(getQaWsUrl(sid));
    } catch (err: any) {
      console.error("Failed to initialize WebSocket:", err);
      setConnectionStatus("disconnected");
      setErrorMessage(err?.message || "Failed to establish WebSocket connection.");
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      reconnectAttemptRef.current = 0;
      setConnectionStatus("connected");
      setErrorMessage(null);
      refreshQuestions(sid); // pick up anything missed while disconnected
    };

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return;
      handleSocketMessage(typeof event.data === "string" ? event.data : "");
    };

    ws.onerror = (err) => {
      if (wsRef.current !== ws) return;
      console.error("Q&A WebSocket error:", err);
    };

    ws.onclose = (event) => {
      if (wsRef.current !== ws) return; // closed on purpose (switching session / unmount)
      wsRef.current = null;
      setConnectionStatus("disconnected");

      // 1008 = policy violation (usually bad or expired token): retrying won't help
      if (event.code === 1008 || event.code === 4001 || event.code === 4003) {
        setErrorMessage("Live Q&A connection was refused (authentication). Please log in again.");
        return;
      }

      const attempt = reconnectAttemptRef.current++;
      const delay = Math.min(RECONNECT_BASE_MS * 2 ** attempt, RECONNECT_MAX_MS);
      if (attempt >= 3) {
        setErrorMessage("Live Q&A connection lost. Retrying automatically…");
      }
      reconnectTimeoutRef.current = setTimeout(() => {
        if (sessionIdRef.current === sid) connectWebSocket();
      }, delay);
    };
  }, [handleSocketMessage, refreshQuestions]);

  // Reconnect when the session changes, and close the socket on unmount
  useEffect(() => {
    sessionIdRef.current = activeSessionId;
    reconnectAttemptRef.current = 0;
    setQuestions([]);
    setSessionInfo(null);
    setErrorMessage(null);
    refreshQuestions(activeSessionId);
    connectWebSocket();

    return () => {
      clearReconnectTimer();
      closeSocket();
    };
  }, [activeSessionId, connectWebSocket, refreshQuestions]);

  // Reconnect at once when the tab becomes visible or the network comes back
  useEffect(() => {
    const revive = () => {
      if (document.visibilityState !== "visible") return;
      const ws = wsRef.current;
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        reconnectAttemptRef.current = 0;
        connectWebSocket();
      }
    };
    window.addEventListener("online", revive);
    document.addEventListener("visibilitychange", revive);
    return () => {
      window.removeEventListener("online", revive);
      document.removeEventListener("visibilitychange", revive);
    };
  }, [connectWebSocket]);

  // Close the socket cleanly on refresh / tab close so the server drops this
  // connection right away instead of keeping a dead one in its broadcast list.
  useEffect(() => {
    const onPageHide = () => {
      clearReconnectTimer();
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws) {
        ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
        try {
          ws.close(1000, "page unload");
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
    };
  }, []);

  // Live auto-sync (same approach as the Polls page): re-load every 3s while the
  // tab is visible, so changes appear almost at once even if the server misses
  // sending a socket event to this connection.
  useEffect(() => {
    if (!isRealSessionId(activeSessionId)) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refreshQuestions(sessionIdRef.current);
    }, LIVE_SYNC_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [activeSessionId, refreshQuestions]);

  const manualReconnect = () => {
    reconnectAttemptRef.current = 0;
    setErrorMessage(null);
    connectWebSocket();
  };

  // Handle Approve Question
  const handleApprove = async (questionId: string) => {
    try {
      setActionLoadingId(questionId);
      const targetSession = activeSessionId || sessionInfo?.id || "";
      if (!isRealSessionId(targetSession)) return;
      await approveQuestionApi(targetSession, questionId);

      // Optimistic update
      setQuestions((prev) =>
        prev.map((q) => (q.id === questionId ? { ...q, status: "approved" } : q))
      );
      success("Question approved for stage presentation!");
    } catch (err: any) {
      console.error("Error approving question:", err);
      toastError(err?.message || "Failed to approve question.");
    } finally {
      setActionLoadingId(null);
    }
  };

  // Handle Reject Question
  const handleReject = async (questionId: string) => {
    try {
      setActionLoadingId(questionId);
      const targetSession = activeSessionId || sessionInfo?.id || "";
      if (!isRealSessionId(targetSession)) return;
      await rejectQuestionApi(targetSession, questionId);

      // Optimistic update
      setQuestions((prev) =>
        prev.map((q) => (q.id === questionId ? { ...q, status: "rejected" } : q))
      );
      info("Question rejected from stage stream.");
    } catch (err: any) {
      console.error("Error rejecting question:", err);
      toastError(err?.message || "Failed to reject question.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const cleanupAnswerRecording = useCallback((discard = true) => {
    discardRecordingRef.current = discard;
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setIsRecordingAnswer(false);
    setRecordingAnswerSeconds(0);
  }, []);

  useEffect(() => () => cleanupAnswerRecording(true), [cleanupAnswerRecording]);

  const resetAnswerFormatting = () => {
    formatRequestRef.current += 1;
    setIsFormattingAnswer(false);
    setPreFormatAnswer(null);
  };

  const openAnswerModal = (q: LiveQuestionItem) => {
    cleanupAnswerRecording(true);
    resetAnswerFormatting();
    setAnsweringQuestion(q);
    setAnswerText(q.answer || "");
    setAnswerMicError(null);
    setIsTranscribingAnswer(false);
  };

  const closeAnswerModal = () => {
    if (isSavingAnswer) return;
    cleanupAnswerRecording(true);
    resetAnswerFormatting();
    setAnsweringQuestion(null);
    setAnswerText("");
    setAnswerMicError(null);
    setIsTranscribingAnswer(false);
  };

  const startAnswerRecording = async () => {
    if (isRecordingAnswer || isTranscribingAnswer || isSavingAnswer || isFormattingAnswer) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      const msg = "Audio recording is not supported in this browser.";
      setAnswerMicError(msg);
      toastError(msg);
      return;
    }

    setAnswerMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const { mimeType, ext } = pickRecorderMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      discardRecordingRef.current = false;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        if (recordingTimerRef.current) {
          clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
        if (mediaRecorderRef.current === recorder) mediaRecorderRef.current = null;
        setIsRecordingAnswer(false);
        setRecordingAnswerSeconds(0);

        if (discardRecordingRef.current) {
          audioChunksRef.current = [];
          return;
        }

        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        audioChunksRef.current = [];

        if (blob.size === 0) {
          const msg = "No audio captured. Please speak and try again.";
          setAnswerMicError(msg);
          toastError(msg);
          return;
        }

        const audioFile = new File([blob], `answer-audio.${ext}`, { type: finalMime });
        setIsTranscribingAnswer(true);
        try {
          const res = await transcribeClinicalAudio(audioFile);
          const transcript = extractTranscribedText(res);
          if (transcript) {
            setPreFormatAnswer(null);
            setAnswerText((prev) => {
              const combined = prev.trim() ? `${prev.trim()} ${transcript}` : transcript;
              return combined.slice(0, ANSWER_MAX_LENGTH);
            });
            success("Audio transcribed into the answer field.");
          } else {
            const msg = "Transcription returned empty text. Please try speaking clearly.";
            setAnswerMicError(msg);
            toastError(msg);
          }
        } catch (err: any) {
          console.error("Error transcribing answer audio:", err);
          const msg = err?.message || "Failed to transcribe recorded audio.";
          setAnswerMicError(msg);
          toastError(msg);
        } finally {
          setIsTranscribingAnswer(false);
        }
      };

      recorder.start(250);
      setIsRecordingAnswer(true);
      setRecordingAnswerSeconds(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingAnswerSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.error("Microphone access error:", err);
      const msg =
        err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError"
          ? "Microphone permission was denied. Please allow mic access in your browser."
          : err?.message || "Could not start microphone recording.";
      setAnswerMicError(msg);
      toastError(msg);
      cleanupAnswerRecording(true);
    }
  };

  const stopAnswerRecording = () => {
    if (!isRecordingAnswer) return;
    discardRecordingRef.current = false;
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    setIsRecordingAnswer(false);
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
  };

  const handleFormatAnswer = async () => {
    if (!answeringQuestion || isFormattingAnswer || isSavingAnswer || isRecordingAnswer || isTranscribingAnswer) return;

    const original = answerText;
    const trimmed = original.trim();
    if (!trimmed) return;

    const targetSession = activeSessionId || answeringQuestion.session_id || sessionInfo?.id || "";
    if (!targetSession) {
      toastError("No session found for this question.");
      return;
    }

    const requestId = ++formatRequestRef.current;
    setIsFormattingAnswer(true);
    try {
      const res = await formatAnswerApi(targetSession, answeringQuestion.id, trimmed);
      if (requestId !== formatRequestRef.current) return;

      const formatted = res?.formatted_answer?.trim();
      if (!formatted || res?.is_formatted === false) {
        toastError("AI could not format this answer. Please try again.");
      } else if (formatted === trimmed) {
        info("The answer is already well formatted.");
      } else {
        setPreFormatAnswer(original);
        setAnswerText(formatted);
        success("Answer formatted. Review it before saving.");
      }
    } catch (err: any) {
      if (requestId !== formatRequestRef.current) return;
      console.error("Error formatting answer:", err);
      toastError(err?.message || "Failed to format answer.");
    } finally {
      if (requestId === formatRequestRef.current) setIsFormattingAnswer(false);
    }
  };

  const handleUndoFormat = () => {
    if (preFormatAnswer === null) return;
    setAnswerText(preFormatAnswer);
    setPreFormatAnswer(null);
  };

  const handleSaveAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answeringQuestion || isSavingAnswer || isRecordingAnswer || isTranscribingAnswer || isFormattingAnswer) return;

    const trimmed = answerText.trim();
    if (!trimmed) {
      toastError("Please enter or speak an answer before saving.");
      return;
    }
    if (trimmed.length > ANSWER_MAX_LENGTH) {
      toastError(`Answer cannot exceed ${ANSWER_MAX_LENGTH} characters.`);
      return;
    }

    const targetSession = activeSessionId || answeringQuestion.session_id || sessionInfo?.id || "";
    if (!isRealSessionId(targetSession)) {
      toastError("No active session selected.");
      return;
    }

    setIsSavingAnswer(true);
    try {
      const updated = await answerQuestionApi(targetSession, answeringQuestion.id, trimmed);
      setQuestions((prev) =>
        prev.map((q) =>
          q.id === answeringQuestion.id
            ? {
                ...q,
                answer: updated?.answer ?? trimmed,
                answered_at: updated?.answered_at ?? new Date().toISOString(),
              }
            : q
        )
      );
      success("Answer saved successfully!");
      cleanupAnswerRecording(true);
      setAnsweringQuestion(null);
      setAnswerText("");
      setAnswerMicError(null);
    } catch (err: any) {
      console.error("Error saving answer:", err);
      toastError(err?.message || "Failed to save answer.");
    } finally {
      setIsSavingAnswer(false);
    }
  };

  // Categories list derived from current questions
  const categories = useMemo(() => {
    const set = new Set<string>();
    questions.forEach((q) => {
      if (q.category) set.add(q.category);
    });
    return Array.from(set);
  }, [questions]);

  // Filtered Questions
  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (statusFilter !== "all" && q.status !== statusFilter) return false;
      if (categoryFilter !== "all" && q.category !== categoryFilter) return false;

      if (search.trim()) {
        const query = search.toLowerCase();
        const inText = (q.text || "").toLowerCase().includes(query);
        const inAuthor = (q.author_name || "").toLowerCase().includes(query);
        const inCategory = (q.category || "").toLowerCase().includes(query);
        const inSummary = (q.ai_summary || "").toLowerCase().includes(query);
        const inAnswer = (q.answer || "").toLowerCase().includes(query);
        if (!inText && !inAuthor && !inCategory && !inSummary && !inAnswer) return false;
      }
      return true;
    });
  }, [questions, statusFilter, categoryFilter, search]);

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, categoryFilter, search]);

  const paginatedQuestions = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return filteredQuestions.slice(startIndex, startIndex + pageSize);
  }, [filteredQuestions, currentPage, pageSize]);

  // Statistics
  const stats = useMemo(() => {
    const total = questions.length;
    const pending = questions.filter((q) => q.status === "pending").length;
    const approved = questions.filter((q) => q.status === "approved").length;
    const rejected = questions.filter((q) => q.status === "rejected").length;
    const totalVotes = questions.reduce((sum, q) => sum + (q.vote_count || 0), 0);
    return { total, pending, approved, rejected, totalVotes };
  }, [questions]);

  // Format Date helper
  const formatDate = (dateStr: string) => {
    if (!dateStr) return "Just now";
    try {
      const d = new Date(dateStr);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch {
      return dateStr;
    }
  };

  // Distinct vote badge colors based on vote count
  const getVoteBadgeClasses = (count: number) => {
    if (count >= 5) {
      return "bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-200 border-purple-300 dark:border-purple-800 shadow-2xs font-extrabold";
    }
    if (count >= 2) {
      return "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 font-bold";
    }
    if (count === 1) {
      return "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800 font-bold";
    }
    return "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700 font-medium";
  };

  return (
    <>
      <PageMeta
        title="Live Q&A Management | KAIZENCON Admin"
        description="Real-time WebSocket audience questions, live moderation table, and stage presentation feed."
      />

      <AdminPageContainer
        title="Live Conference Q&A Moderation"
        subtitle="Real-time WebSocket connection to KAIZENCON Session Stream. Review, approve, and project live audience inquiries."
        actionButton={
          <div className="flex flex-wrap items-center gap-2">
            {/* Session Switcher Dropdown */}
            {availableSessions.length > 0 && (
              <select
                value={activeSessionId}
                onChange={(e) => {
                  const newId = e.target.value;
                  setActiveSessionId(newId);
                  setSearchParams({ session_id: newId });
                }}
                className="max-w-[200px] sm:max-w-xs truncate px-2.5 py-1.5 text-xs border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-[#AA2D7B] font-medium"
                title="Select active session to moderate"
              >
                {availableSessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.status || "draft"}) {s.join_code ? `[${s.join_code}]` : ""}
                  </option>
                ))}
              </select>
            )}

            {/* Live connection indicator */}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                connectionStatus === "connected"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : connectionStatus === "connecting"
                  ? "bg-amber-50 text-amber-700 border-amber-200"
                  : "bg-red-50 text-red-700 border-red-200"
              }`}
              title="Live Q&A WebSocket status"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  connectionStatus === "connected"
                    ? "bg-emerald-500 animate-pulse"
                    : connectionStatus === "connecting"
                    ? "bg-amber-500"
                    : "bg-red-500"
                }`}
              />
              {connectionStatus === "connected" ? "Live" : connectionStatus === "connecting" ? "Connecting…" : "Offline"}
            </span>

            {/* Reconnect button if disconnected */}
            {connectionStatus === "disconnected" && (
              <button
                onClick={manualReconnect}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-300 transition-colors"
              >
                Reconnect
              </button>
            )}

            {/* Stage Presenter Mode button */}
            <button
              onClick={() => setIsPresenterMode(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#AA2D7B] text-white hover:bg-[#8e2566] shadow-xs transition-colors"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="3" width="20" height="14" rx="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
              </svg>
              Podium Screen Mode
            </button>
          </div>
        }
      >
        {/* Session Info Ribbon */}
      
        {/* Error notification if any */}
        {errorMessage && (
          <div className="mb-4 p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
            <span>{errorMessage}</span>
            <button
              onClick={manualReconnect}
              className="font-bold underline ml-2 cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        )}

        {/* Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mb-6">
          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-2xs">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Total Live Questions</span>
            <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{stats.total}</p>
            <span className="text-[11px] text-gray-400">Synced via WebSocket</span>
          </div>

          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-amber-200 dark:border-amber-900/50 shadow-2xs">
            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Pending Moderation</span>
            <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{stats.pending}</p>
            <span className="text-[11px] text-gray-400">Requires review</span>
          </div>

          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/50 shadow-2xs">
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Approved for Stage</span>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{stats.approved}</p>
            <span className="text-[11px] text-gray-400">Live on podium display</span>
          </div>

          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-pink-200 dark:border-pink-900/50 shadow-2xs">
            <span className="text-xs font-medium text-pink-600 dark:text-pink-400">Total Audience Upvotes</span>
            <p className="text-2xl font-bold text-pink-600 dark:text-pink-400 mt-1">{stats.totalVotes}</p>
            <span className="text-[11px] text-gray-400">Delegate engagement</span>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="bg-gray-50/70 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-800 rounded-xl p-3.5 mb-5 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Search live questions, delegate name, or category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-800 dark:text-gray-200 outline-none focus:border-[#AA2D7B]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Category Filter */}
            {categories.length > 0 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-700 dark:text-gray-300 outline-none"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}

            {/* Status Tabs */}
            <div className="inline-flex p-0.5 bg-gray-200 dark:bg-gray-800 rounded-lg text-xs font-medium">
              {[
                { id: "all", label: "All" },
                { id: "pending", label: "Pending" },
                { id: "approved", label: "Approved" },
                { id: "rejected", label: "Rejected" },
              ].map((st) => (
                <button
                  key={st.id}
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-2.5 py-1 rounded-md transition-all ${
                    statusFilter === st.id
                      ? "bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-2xs font-semibold"
                      : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* LIVE QUESTIONS DATA TABLE */}
        <div className="overflow-x-auto bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-2xs">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800 text-left text-xs">
            <thead className="bg-gray-50/80 dark:bg-gray-800/50 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
              <tr>
                <th scope="col" className="px-4 py-3 min-w-[320px]">
                  Audience Question &amp; Summary
                </th>
                <th scope="col" className="px-4 py-3 w-20 text-center">
                  Votes
                </th>
                <th scope="col" className="px-4 py-3 min-w-[140px]">
                  Submitter
                </th>
                <th scope="col" className="px-4 py-3">
                  Category
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  Time
                </th>
                <th scope="col" className="px-4 py-3 text-center">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-800 bg-white dark:bg-gray-900">
              {filteredQuestions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                    {connectionStatus === "connecting" ? (
                      <div className="flex flex-col items-center justify-center gap-2">
                        <div className="w-5 h-5 border-2 border-[#AA2D7B] border-t-transparent rounded-full animate-spin" />
                        <span>Connecting to live Q&amp;A session stream...</span>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <p className="font-semibold text-gray-700 dark:text-gray-300">No questions available in this session.</p>
                        <p className="text-xs text-gray-400">Incoming audience questions will appear here in real time as delegates submit them.</p>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedQuestions.map((q) => {
                  const isLoading = actionLoadingId === q.id;

                  return (
                    <tr
                      key={q.id}
                      className="hover:bg-gray-50/60 dark:hover:bg-gray-800/40 transition-colors"
                    >
                      {/* 1. Question Text & AI Summary Column */}
                      <td className="px-4 py-3 align-top">
                        <p className="text-sm font-semibold text-gray-900 dark:text-white leading-snug">
                          {q.text}
                        </p>
                        {q.ai_summary && q.ai_summary !== q.text && (
                          <p className="mt-1 text-[11px] text-indigo-700 dark:text-indigo-300">
                            <span className="font-bold">AI Summary:</span> {q.ai_summary}
                          </p>
                        )}
                        <span className="text-[10px] text-gray-400 font-mono mt-1 block">ID: {q.id}</span>
                      </td>

                      {/* 2. Votes Column (2nd Column with distinct color badge) */}
                      <td className="px-4 py-3 align-top text-center whitespace-nowrap">
                        <div
                          className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-md text-xs border ${getVoteBadgeClasses(
                            q.vote_count || 0
                          )}`}
                          title={`${q.vote_count || 0} votes`}
                        >
                          <span className={q.vote_count ? "text-current" : "text-gray-400"}>▲</span>
                          <span>{q.vote_count || 0}</span>
                        </div>
                      </td>

                      {/* 3. Submitter Column */}
                      <td className="px-4 py-3 align-top text-gray-700 dark:text-gray-300 font-medium">
                        {q.author_name ? (
                          <span>{q.author_name}</span>
                        ) : (
                          <span className="italic text-gray-400">Anonymous</span>
                        )}
                      </td>

                      {/* Category */}
                      <td className="px-4 py-3 align-top">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/40">
                          {q.category || "General"}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3 align-top">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            q.status === "approved"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200"
                              : q.status === "rejected"
                              ? "bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 border border-red-200"
                              : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              q.status === "approved"
                                ? "bg-emerald-500"
                                : q.status === "rejected"
                                ? "bg-red-500"
                                : "bg-amber-500"
                            }`}
                          />
                          {q.status}
                        </span>
                      </td>

                      {/* Time */}
                      <td className="px-4 py-3 align-top text-gray-400 whitespace-nowrap">
                        {formatDate(q.created_at)}
                      </td>

                      {/* Moderator Action Buttons */}
                      <td className="px-4 py-3 align-top text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-center">
                          {q.answer && (
                            <button
                              type="button"
                              onClick={() => setViewingAnswerQuestion(q)}
                              disabled={isLoading}
                              className="p-1.5 text-xs font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-900/50 rounded-lg border border-teal-200 dark:border-teal-800 transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center"
                              data-tooltip="View Answer"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                              </svg>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openAnswerModal(q)}
                            disabled={isLoading}
                            className={`p-1.5 text-xs font-semibold rounded-lg border transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center ${
                              q.answer
                                ? "text-[#AA2D7B] dark:text-pink-300 bg-pink-50 dark:bg-pink-950/40 hover:bg-pink-100 dark:hover:bg-pink-900/50 border-pink-200 dark:border-pink-800"
                                : "text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 border-indigo-200 dark:border-indigo-800"
                            }`}
                            data-tooltip={q.answer ? "Edit Answer" : "Write Answer"}
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                              <path d="M12 20h9" />
                              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                            </svg>
                          </button>

                          {q.status !== "approved" && (
                            <button
                              type="button"
                              onClick={() => handleApprove(q.id)}
                              disabled={isLoading}
                              className="p-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-lg border border-emerald-200 dark:border-emerald-800 transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center"
                              data-tooltip="Approve Question"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path d="M20 6 9 17l-5-5" />
                              </svg>
                            </button>
                          )}

                          {q.status !== "rejected" && (
                            <button
                              type="button"
                              onClick={() => handleReject(q.id)}
                              disabled={isLoading}
                              className="p-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-lg border border-rose-200 dark:border-rose-800 transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center"
                              data-tooltip="Reject Question"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          {/* Pagination Controls Bar */}
          <TablePagination
            currentPage={currentPage}
            totalItems={filteredQuestions.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setCurrentPage(1);
            }}
            itemName="questions"
          />
        </div>
      </AdminPageContainer>

      {/* FULLSCREEN PODIUM PRESENTER MODE */}
      {isPresenterMode && (
        <div
          className="fixed inset-0 z-50 p-6 md:p-8 flex flex-col overflow-y-auto transition-colors duration-200"
          style={{
            backgroundColor: "#FAF7F9",
            color: "#55355E",
          }}
        >
          {/* Top Bar Header */}
          <div
            className="flex items-center justify-between pb-5 px-6 py-4 rounded-2xl shadow-xs transition-colors"
            style={{
              backgroundColor: "#FFFFFF",
              border: "1px solid #EADDE7",
            }}
          >
            <div className="flex items-center gap-3.5">
              <span
                className="w-3.5 h-3.5 rounded-full animate-pulse"
                style={{
                  backgroundColor: "#AA2D7B",
                  boxShadow: "0 0 12px rgba(170, 45, 123, 0.5)",
                }}
              />
              <div>
                <h1 className="text-xl md:text-2xl font-extrabold tracking-tight">
                  <span style={{ color: "#55355E" }}>
                    KAIZENCON 2027 ·{" "}
                  </span>
                  <span
                    style={{
                      background: "linear-gradient(90deg, #7C3369 0%, #AA2D7B 100%)",
                      WebkitBackgroundClip: "text",
                      WebkitTextFillColor: "transparent",
                    }}
                  >
                    LIVE STAGE Q&amp;A FEED
                  </span>
                </h1>
                <p
                  className="text-xs md:text-sm font-medium mt-0.5"
                  style={{ color: "#7B6282" }}
                >
                  {sessionInfo?.title || "Auditorium Live Discussion"} • {sessionInfo?.speaker_name || "Faculty Stage"}
                </p>
              </div>
            </div>

            {/* Actions: Exit Fullscreen */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsPresenterMode(false)}
                className="px-4 py-2 text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                style={{ backgroundColor: "#AA2D7B" }}
                onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.backgroundColor = "#8E2566")}
                onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.backgroundColor = "#AA2D7B")}
              >
                ✕ Exit Fullscreen
              </button>
            </div>
          </div>

          {/* Active Questions Stream on Stage */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mt-7 flex-1">
            {/* Approved Questions (Left Column) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-1">
                <span
                  className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-2"
                  style={{ color: "#AA2D7B" }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: "#AA2D7B" }}
                  />
                  Approved Audience Questions (Live)
                </span>
                <span
                  className="text-xs font-bold px-2.5 py-0.5 rounded-full"
                  style={{
                    backgroundColor: "#FCE7F3",
                    color: "#AA2D7B",
                    border: "1px solid #FBCFE8",
                  }}
                >
                  {questions.filter((q) => q.status === "approved").length} Live
                </span>
              </div>

              {questions
                .filter((q) => q.status === "approved")
                .map((q) => (
                  <div
                    key={q.id}
                    className="p-6 rounded-2xl border transition-all"
                    style={{
                      backgroundColor: "#FFFFFF",
                      borderColor: "#EADDE7",
                      boxShadow: "0 4px 20px -2px rgba(85, 53, 94, 0.08)",
                    }}
                  >
                    <div className="flex items-center justify-between text-xs mb-3">
                      <span
                        className="px-3 py-1 rounded-full font-bold text-xs"
                        style={{
                          backgroundColor: "#F3E8FF",
                          color: "#7C3369",
                          border: "1px solid #E9D5FF",
                        }}
                      >
                        {q.category || "General"}
                      </span>
                      <div
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
                        style={{
                          backgroundColor: (q.vote_count || 0) >= 5
                            ? "#FCE7F3"
                            : (q.vote_count || 0) >= 2
                            ? "#FEF3C7"
                            : (q.vote_count || 0) === 1
                            ? "#EFF6FF"
                            : "#F3F4F6",
                          color: (q.vote_count || 0) >= 5
                            ? "#AA2D7B"
                            : (q.vote_count || 0) >= 2
                            ? "#D97706"
                            : (q.vote_count || 0) === 1
                            ? "#2563EB"
                            : "#6B7280",
                          border: (q.vote_count || 0) >= 5
                            ? "1px solid #FBCFE8"
                            : (q.vote_count || 0) >= 2
                            ? "1px solid #FDE68A"
                            : (q.vote_count || 0) === 1
                            ? "1px solid #BFDBFE"
                            : "1px solid #E5E7EB",
                        }}
                      >
                        <span>▲</span>
                        <span>{q.vote_count || 0} votes</span>
                      </div>
                    </div>

                    <p
                      className="text-lg md:text-xl font-bold leading-relaxed mb-4"
                      style={{ color: "#3A1F42" }}
                    >
                      &ldquo;{q.text}&rdquo;
                    </p>

                    {q.answer && (
                      <div
                        className="mb-4 px-4 py-3 rounded-xl text-sm leading-relaxed"
                        style={{
                          backgroundColor: "#FAF5F9",
                          border: "1px solid #EADDE7",
                          color: "#55355E",
                        }}
                      >
                        <span className="font-bold mr-1.5" style={{ color: "#AA2D7B" }}>
                          Answer:
                        </span>
                        {q.answer}
                      </div>
                    )}

                    <div
                      className="flex items-center justify-between text-xs font-semibold pt-3 border-t"
                      style={{
                        borderColor: "#F5EEF4",
                        color: "#7B6282",
                      }}
                    >
                      <span
                        className="font-bold flex items-center gap-1.5"
                        style={{ color: "#55355E" }}
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: "#AA2D7B" }} />
                        {q.author_name || "Anonymous Delegate"}
                      </span>
                      <span style={{ color: "#9A81A1" }}>
                        {formatDate(q.created_at)}
                      </span>
                    </div>
                  </div>
                ))}

              {questions.filter((q) => q.status === "approved").length === 0 && (
                <div
                  className="p-10 rounded-2xl border text-center text-sm"
                  style={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#EADDE7",
                    borderStyle: "dashed",
                    color: "#7B6282",
                  }}
                >
                  <p className="font-semibold mb-1" style={{ color: "#55355E" }}>
                    No questions approved for stage display yet.
                  </p>
                  <p className="text-xs" style={{ color: "#9A81A1" }}>
                    Click &ldquo;Push to Stage&rdquo; on incoming questions in the queue to project them live.
                  </p>
                </div>
              )}
            </div>

            {/* Pending Questions in Moderator Queue (Right Column) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-1">
                <span
                  className="text-xs font-extrabold uppercase tracking-wider"
                  style={{ color: "#B45309" }}
                >
                  Incoming Moderator Queue
                </span>
                <span
                  className="text-xs font-bold px-2.5 py-0.5 rounded-full"
                  style={{
                    backgroundColor: "#FEF3C7",
                    color: "#92400E",
                    border: "1px solid #FDE68A",
                  }}
                >
                  {questions.filter((q) => q.status === "pending").length} Pending
                </span>
              </div>

              {questions
                .filter((q) => q.status === "pending")
                .map((q) => (
                  <div
                    key={q.id}
                    className="p-5 rounded-2xl border transition-all"
                    style={{
                      backgroundColor: "#FFFFFF",
                      borderColor: "#FED7AA",
                      boxShadow: "0 4px 16px -2px rgba(180, 83, 9, 0.08)",
                    }}
                  >
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span
                        className="px-2.5 py-0.5 rounded-md font-semibold text-[11px]"
                        style={{
                          backgroundColor: "#FFFBEB",
                          color: "#B45309",
                          border: "1px solid #FDE68A",
                        }}
                      >
                        Pending Moderation
                      </span>
                      <span
                        className="font-bold text-xs"
                        style={{ color: "#D97706" }}
                      >
                        ▲ {q.vote_count || 0} votes
                      </span>
                    </div>

                    <p
                      className="text-sm md:text-base font-semibold leading-normal mb-3"
                      style={{ color: "#2B1B2F" }}
                    >
                      &ldquo;{q.text}&rdquo;
                    </p>

                    <div
                      className="flex items-center justify-between text-xs pt-2.5 border-t"
                      style={{
                        borderColor: "#FEF3C7",
                        color: "#7B6282",
                      }}
                    >
                      <span className="font-medium" style={{ color: "#55355E" }}>
                        {q.author_name || "Anonymous"}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleApprove(q.id)}
                        className="px-3.5 py-1.5 rounded-lg text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                        style={{ backgroundColor: "#16A34A" }}
                        onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.backgroundColor = "#15803D")}
                        onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.backgroundColor = "#16A34A")}
                      >
                        Push to Stage
                      </button>
                    </div>
                  </div>
                ))}

              {questions.filter((q) => q.status === "pending").length === 0 && (
                <div
                  className="p-10 rounded-2xl border text-center text-sm"
                  style={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#EADDE7",
                    borderStyle: "dashed",
                    color: "#7B6282",
                  }}
                >
                  <p className="font-semibold" style={{ color: "#16A34A" }}>
                    Queue is clear. No pending questions.
                  </p>
                  <p className="text-xs mt-1" style={{ color: "#7B6282" }}>
                    All audience inquiries have been moderated.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* WRITE / SPEAK ANSWER MODAL */}
      {answeringQuestion && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <form
            onSubmit={handleSaveAnswer}
            className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-3xl w-full p-6 sm:p-7 space-y-4 border border-gray-200 dark:border-gray-700 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                  {answeringQuestion.answer ? "Edit Answer" : "Write Answer"}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  {answeringQuestion.author_name || "Anonymous Delegate"} · ID {answeringQuestion.id}
                </p>
              </div>
              <button
                type="button"
                onClick={closeAnswerModal}
                disabled={isSavingAnswer}
                className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-lg cursor-pointer disabled:opacity-50"
                aria-label="Close answer dialog"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-3 rounded-lg bg-gray-50 dark:bg-gray-900/60 border border-gray-200 dark:border-gray-700">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#AA2D7B] mb-1">Question</p>
              <p className="text-sm font-medium text-gray-800 dark:text-gray-200 leading-snug">
                {answeringQuestion.text}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="qa-answer-input"
                  className="block text-xs font-semibold text-gray-700 dark:text-gray-300"
                >
                  Answer
                </label>

                {isRecordingAnswer ? (
                  <button
                    type="button"
                    onClick={stopAnswerRecording}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors cursor-pointer"
                  >
                    <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                    <StopIcon className="w-3.5 h-3.5" />
                    <span>Stop ({formatRecordingSeconds(recordingAnswerSeconds)})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startAnswerRecording}
                    disabled={isTranscribingAnswer || isSavingAnswer || isFormattingAnswer}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    title="Speak your answer using the microphone"
                  >
                    {isTranscribingAnswer ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                        <span>Transcribing...</span>
                      </>
                    ) : (
                      <>
                        <MicrophoneIcon className="w-3.5 h-3.5" />
                        <span>Speak Answer</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 focus-within:border-[#AA2D7B] focus-within:ring-1 focus-within:ring-[#AA2D7B]">
                <textarea
                  id="qa-answer-input"
                  rows={10}
                  maxLength={ANSWER_MAX_LENGTH}
                  value={answerText}
                  onChange={(e) => {
                    setAnswerText(e.target.value);
                    setPreFormatAnswer(null);
                  }}
                  disabled={isSavingAnswer || isTranscribingAnswer || isFormattingAnswer}
                  placeholder="Type the answer or click Speak Answer to dictate via microphone..."
                  className="block w-full min-h-[200px] resize-y text-sm px-3.5 py-3 rounded-t-lg border-0 bg-transparent text-gray-800 dark:text-gray-200 outline-none focus:ring-0 disabled:opacity-60 leading-relaxed"
                />
                <div className="flex items-center justify-end gap-2 px-2.5 pb-2.5 pt-1">
                  {preFormatAnswer !== null && !isFormattingAnswer && (
                    <button
                      type="button"
                      onClick={handleUndoFormat}
                      disabled={isSavingAnswer || isRecordingAnswer || isTranscribingAnswer}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                      title="Restore the text from before AI formatting"
                    >
                      Undo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleFormatAnswer}
                    disabled={
                      isFormattingAnswer || isSavingAnswer || isRecordingAnswer || isTranscribingAnswer || !answerText.trim()
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#AA2D7B]/10 text-[#AA2D7B] dark:text-pink-300 border border-[#AA2D7B]/25 hover:bg-[#AA2D7B]/20 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    title="Clean up the formatting of this answer with AI"
                  >
                    {isFormattingAnswer ? (
                      <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M10 3l1.9 5.1L17 10l-5.1 1.9L10 17l-1.9-5.1L3 10l5.1-1.9L10 3zM18 14l1 2.9 3 1.1-3 1.1L18 22l-1-2.9-3-1.1 3-1.1 1-2.9z" />
                      </svg>
                    )}
                    <span>{isFormattingAnswer ? "Formatting..." : "AI Format"}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between mt-1.5 text-[11px]">
                <span className="text-gray-400">
                  {isRecordingAnswer
                    ? "Listening... Click Stop when finished speaking."
                    : isTranscribingAnswer
                    ? "Converting speech to text..."
                    : isFormattingAnswer
                    ? "Formatting your answer with AI..."
                    : "You can edit the transcribed text before saving."}
                </span>
                <span className="text-gray-400 font-mono">
                  {answerText.length}/{ANSWER_MAX_LENGTH}
                </span>
              </div>

              {answerMicError && (
                <div
                  role="alert"
                  className="mt-2 p-2.5 rounded-lg text-xs bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                >
                  {answerMicError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={closeAnswerModal}
                disabled={isSavingAnswer}
                className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingAnswer || isRecordingAnswer || isTranscribingAnswer || isFormattingAnswer || !answerText.trim()}
                className="px-4 py-2 text-sm font-semibold bg-[#AA2D7B] hover:bg-[#8e2566] text-white rounded-lg transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSavingAnswer ? "Saving..." : "Save Answer"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VIEW ANSWER MODAL */}
      {viewingAnswerQuestion && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-3xl w-full p-6 sm:p-7 space-y-4 border border-gray-200 dark:border-gray-700 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">Question Answer</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  {viewingAnswerQuestion.author_name || "Anonymous Delegate"} · ID {viewingAnswerQuestion.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingAnswerQuestion(null)}
                className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-lg cursor-pointer"
                aria-label="Close answer preview"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-gray-50 dark:bg-gray-900/60 border border-gray-200 dark:border-gray-700">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#AA2D7B] mb-1">Question</p>
              <p className="text-sm font-semibold text-gray-900 dark:text-gray-100 leading-snug">
                {viewingAnswerQuestion.text}
              </p>
            </div>

            <div className="p-4 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Answer
                </p>
                {viewingAnswerQuestion.answered_at && (
                  <span className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                    {formatDate(viewingAnswerQuestion.answered_at)}
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-line leading-relaxed">
                {viewingAnswerQuestion.answer}
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setViewingAnswerQuestion(null)}
                className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewingAnswerQuestion;
                  setViewingAnswerQuestion(null);
                  openAnswerModal(target);
                }}
                className="px-4 py-2 text-sm font-semibold bg-[#AA2D7B] hover:bg-[#8e2566] text-white rounded-lg transition-colors cursor-pointer"
              >
                Edit Answer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
