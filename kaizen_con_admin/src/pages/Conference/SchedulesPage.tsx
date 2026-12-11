import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router";
import PageMeta from "../../components/common/PageMeta";
import { FeedbackIcon } from "../../components/common/FeedbackIcon";
import { AdminPageContainer } from "../../components/common/AdminPageContainer";
import { TablePagination } from "../../components/common/TablePagination";
import { BASE_URL, createSession, deleteSession, getSessionById, getSessions, getSpeakers } from "../../api/ApiPath";
import { stripDescriptionHtml, toSafeDescriptionHtml } from "../../utils/formatDescription";

/** session_pdf limits from POST /api/schedules: PDF only, max 25 MB. */
const SESSION_PDF_MAX_BYTES = 25 * 1024 * 1024;
const DEFAULT_CATEGORY = "Other";

const formatFileSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const sessionPdfUrl = (path?: string | null) => {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${BASE_URL}${path.startsWith("/") ? "" : "/"}${path}`;
};
import { useToast } from "../../context/ToastContext";
import Swal from "sweetalert2";
import { MultiSelectSpeakers } from "../../components/common/MultiSelectSpeakers";
import { DatePicker } from "../../components/common/DatePicker";
import { TimePicker } from "../../components/common/TimePicker";
import RichTextEditor from "../../components/common/RichTextEditor";
import AttendanceOtpModal from "./AttendanceOtpModal";

export interface SessionItem {
  id: number;
  speaker_id?: number | string | null;
  speaker_ids?: number[];
  speakers?: Array<{
    id: number;
    speaker_id?: string;
    first_name?: string;
    last_name?: string;
    name?: string;
    designation?: string;
    speciality?: string;
    institution?: string;
    profile_image_url?: string;
    [key: string]: any;
  }>;
  category: string;
  title: string;
  description: string;
  key_learning_objectives?: string | null;
  event_date: string;
  start_time: string;
  end_time: string;
  venue: string;
  room: string;
  /** Number of talks in the session (>= 0). */
  talks?: number | null;
  /** Conference day number (>= 1). */
  day?: number | null;
  speaker_name?: string;
  /** Server-relative path of the uploaded session PDF, or null. */
  session_pdf?: string | null;
  [key: string]: any;
}

export interface SpeakerOption {
  id: number;
  speaker_id?: string;
  first_name: string;
  last_name: string;
  speciality?: string;
  designation?: string;
  institution?: string;
  profile_image_url?: string;
}

// Format full speaker name cleanly without duplicate "Dr."
export const formatSpeakerName = (sp: { first_name?: string; last_name?: string; name?: string }): string => {
  if (sp.name) {
    const trimmed = sp.name.trim();
    return /^dr\.?\s+/i.test(trimmed) ? trimmed : `Dr. ${trimmed}`;
  }
  const full = `${sp.first_name || ""} ${sp.last_name || ""}`.trim();
  if (!full) return "";
  return /^dr\.?\s+/i.test(full) ? full : `Dr. ${full}`;
};

// Robust helper to extract speaker IDs from any session format (speakers: [...], speaker_ids: [...], speaker_id: ...)
export const getSessionSpeakerIds = (session: any): number[] => {
  if (!session) return [];

  // 1. From session.speakers array (objects or IDs)
  if (Array.isArray(session.speakers) && session.speakers.length > 0) {
    const ids: number[] = [];
    session.speakers.forEach((sp: any) => {
      if (typeof sp === "number") {
        ids.push(sp);
      } else if (typeof sp === "string" && !isNaN(Number(sp))) {
        ids.push(Number(sp));
      } else if (sp && typeof sp === "object") {
        if (sp.id !== undefined && sp.id !== null) {
          const num = Number(sp.id);
          if (!isNaN(num)) ids.push(num);
        } else if (sp.speaker_id !== undefined && sp.speaker_id !== null && !isNaN(Number(sp.speaker_id))) {
          ids.push(Number(sp.speaker_id));
        }
      }
    });
    if (ids.length > 0) return Array.from(new Set(ids));
  }

  // 2. From session.speaker_ids array
  if (Array.isArray(session.speaker_ids) && session.speaker_ids.length > 0) {
    const ids = session.speaker_ids.map(Number).filter((n: number) => !isNaN(n));
    if (ids.length > 0) return Array.from(new Set(ids));
  }

  // 3. From session.speaker_id
  if (session.speaker_id !== undefined && session.speaker_id !== null && session.speaker_id !== "") {
    const num = Number(session.speaker_id);
    if (!isNaN(num) && num > 0) return [num];
  }

  // 4. From single session.speaker object
  if (session.speaker && typeof session.speaker === "object" && session.speaker.id) {
    const num = Number(session.speaker.id);
    if (!isNaN(num)) return [num];
  }

  return [];
};

export default function SchedulesPage() {
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  // Sessions and Speakers state
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [speakers, setSpeakers] = useState<SpeakerOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);

  // Filters & Search
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("All");
  const [dateFilter, setDateFilter] = useState<string>("All");

  // Create / Edit Session Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<SessionItem | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form Fields
  const [title, setTitle] = useState("");
  const [selectedSpeakerIds, setSelectedSpeakerIds] = useState<number[]>([]);
  const [category, setCategory] = useState(DEFAULT_CATEGORY);
  const [eventDate, setEventDate] = useState("2027-01-01");
  const [startTime, setStartTime] = useState("09:00:00");
  const [endTime, setEndTime] = useState("10:00:00");
  const [venue, setVenue] = useState("RK Hospital Conference Hall");
  const [room, setRoom] = useState("Hall A");
  const [talks, setTalks] = useState("");
  const [day, setDay] = useState("");
  const [description, setDescription] = useState("");
  const [keyLearningObjectives, setKeyLearningObjectives] = useState("");
  const [sessionPdf, setSessionPdf] = useState<File | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const pdfInputRef = React.useRef<HTMLInputElement>(null);

  const resetPdfField = () => {
    setSessionPdf(null);
    setPdfError(null);
    if (pdfInputRef.current) pdfInputRef.current.value = "";
  };

  const handlePdfChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setPdfError(null);
    if (!file) {
      setSessionPdf(null);
      return;
    }
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (!isPdf) {
      setPdfError("Only PDF files are allowed.");
      setSessionPdf(null);
      e.target.value = "";
      return;
    }
    if (file.size > SESSION_PDF_MAX_BYTES) {
      setPdfError(`File is ${formatFileSize(file.size)} — the maximum is 25 MB.`);
      setSessionPdf(null);
      e.target.value = "";
      return;
    }
    setSessionPdf(file);
  };

  // Session Details (Get by ID) Modal State
  const [selectedSession, setSelectedSession] = useState<SessionItem | null>(null);
  const [otpSession, setOtpSession] = useState<SessionItem | null>(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);


  // Fetch Speakers list to map speaker_id -> speaker details
  const fetchSpeakersData = useCallback(async () => {
    try {
      const res: any = await getSpeakers();
      if (res && Array.isArray(res.results)) {
        setSpeakers((prev) => {
          const map = new Map<number, SpeakerOption>();
          prev.forEach((s) => map.set(Number(s.id), s));
          res.results.forEach((s: any) => {
            if (s && s.id !== undefined) {
              map.set(Number(s.id), {
                id: Number(s.id),
                speaker_id: s.speaker_id,
                first_name: s.first_name || "",
                last_name: s.last_name || "",
                speciality: s.speciality,
                designation: s.designation,
                institution: s.institution,
                profile_image_url: s.profile_image_url,
              });
            }
          });
          return Array.from(map.values());
        });
      }
    } catch (err) {
      console.warn("Could not load speakers list for sessions:", err);
    }
  }, []);

  // Fetch all sessions from http://192.168.29.201:8000/api/schedules
  const fetchSessionsData = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setApiError(null);

    try {
      const data: any = await getSessions();

      if (Array.isArray(data)) {
        setSessions(data as SessionItem[]);

        // Extract and merge any embedded speaker objects from live sessions
        const embeddedSpeakers: SpeakerOption[] = [];
        data.forEach((sess: any) => {
          if (Array.isArray(sess.speakers)) {
            sess.speakers.forEach((sp: any) => {
              if (sp && sp.id !== undefined) {
                embeddedSpeakers.push({
                  id: Number(sp.id),
                  speaker_id: sp.speaker_id,
                  first_name: sp.first_name || sp.name || "",
                  last_name: sp.last_name || "",
                  speciality: sp.speciality,
                  designation: sp.designation,
                  institution: sp.institution,
                  profile_image_url: sp.profile_image_url,
                });
              }
            });
          }
        });

        if (embeddedSpeakers.length > 0) {
          setSpeakers((prev) => {
            const map = new Map<number, SpeakerOption>();
            prev.forEach((s) => map.set(Number(s.id), s));
            embeddedSpeakers.forEach((s) => {
              if (!map.has(s.id)) {
                map.set(s.id, s);
              }
            });
            return Array.from(map.values());
          });
        }
      } else {
        setSessions([]);
      }
    } catch (err: any) {
      console.warn("Could not fetch sessions from live schedules API:", err);
      const message = err?.message || "Live schedules API not reachable.";
      setApiError(message);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSessionsData();
    fetchSpeakersData();
  }, [fetchSessionsData, fetchSpeakersData]);

  // Helper to find speaker by ID
  const getSpeakerInfo = useCallback(
    (spId: number | string | null | undefined) => {
      if (!spId && spId !== 0) return null;
      const numId = Number(spId);
      return (
        speakers.find(
          (s) =>
            Number(s.id) === numId ||
            s.speaker_id === spId ||
            String(s.id) === String(spId)
        ) || null
      );
    },
    [speakers]
  );

  // Helper to get formatted speaker display string
  const getSpeakerDisplayName = useCallback(
    (session: any): string => {
      if (!session) return "General Session";

      // 1. If explicit speaker_name is present
      if (typeof session.speaker_name === "string" && session.speaker_name.trim()) {
        return session.speaker_name.trim();
      }

      // 2. If session.speakers is an array of objects
      if (Array.isArray(session.speakers) && session.speakers.length > 0) {
        const names = session.speakers
          .map((sp: any) => {
            if (!sp) return null;
            if (typeof sp === "string" && isNaN(Number(sp))) return sp;
            if (typeof sp === "object") {
              const formatted = formatSpeakerName(sp);
              if (formatted) return formatted;
              if (sp.id) {
                const matched = getSpeakerInfo(sp.id);
                if (matched) return formatSpeakerName(matched);
                return `Speaker #${sp.id}`;
              }
            } else if (typeof sp === "number") {
              const matched = getSpeakerInfo(sp);
              if (matched) return formatSpeakerName(matched);
              return `Speaker #${sp}`;
            }
            return null;
          })
          .filter(Boolean);

        if (names.length > 0) {
          return names.join(", ");
        }
      }

      // 3. Fallback to session speaker IDs lookup
      const ids = getSessionSpeakerIds(session);
      if (ids.length > 0) {
        const names = ids
          .map((id) => {
            const sp = getSpeakerInfo(id);
            return sp ? formatSpeakerName(sp) : `Speaker #${id}`;
          })
          .filter(Boolean);

        if (names.length > 0) {
          return names.join(", ");
        }
      }

      // 4. Single speaker object
      if (session.speaker && typeof session.speaker === "object") {
        const formatted = formatSpeakerName(session.speaker);
        if (formatted) return formatted;
      }

      return session.category?.toLowerCase() === "break"
        ? "Break / Refreshments"
        : "General Session";
    },
    [getSpeakerInfo]
  );

  // View session details by ID
  const handleViewSessionById = async (session: SessionItem) => {
    setSelectedSession(session);
    setIsDetailsModalOpen(true);
    setIsLoadingDetails(true);

    try {
      // Query GET /api/schedules?id={id}
      const freshData: any = await getSessionById(session.id);
      if (freshData && freshData.id) {
        setSelectedSession(freshData as SessionItem);

        // Also merge any fresh embedded speakers
        if (Array.isArray(freshData.speakers) && freshData.speakers.length > 0) {
          setSpeakers((prev) => {
            const map = new Map<number, SpeakerOption>();
            prev.forEach((s) => map.set(Number(s.id), s));
            freshData.speakers.forEach((sp: any) => {
              if (sp && sp.id !== undefined && !map.has(Number(sp.id))) {
                map.set(Number(sp.id), {
                  id: Number(sp.id),
                  speaker_id: sp.speaker_id,
                  first_name: sp.first_name || sp.name || "",
                  last_name: sp.last_name || "",
                  speciality: sp.speciality,
                  designation: sp.designation,
                  institution: sp.institution,
                  profile_image_url: sp.profile_image_url,
                });
              }
            });
            return Array.from(map.values());
          });
        }
      }
    } catch (err) {
      console.log("Details lookup note:", err);
    } finally {
      setIsLoadingDetails(false);
    }
  };


  // Open Add Modal
  const handleOpenAddModal = () => {
    setEditingSession(null);
    setTitle("");
    setSelectedSpeakerIds([]);
    setCategory(DEFAULT_CATEGORY);
    setEventDate("2027-01-01");
    setStartTime("09:00:00");
    setEndTime("10:00:00");
    setVenue("Hayatt Regency Ahmedabad");
    setRoom("Hall A");
    setTalks("");
    setDay("");
    setDescription("");
    setKeyLearningObjectives("");
    resetPdfField();
    setFormError(null);
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (session: SessionItem) => {
    setEditingSession(session);
    setTitle(session.title || "");

    // Extract speaker IDs
    const initialSpeakerIds = getSessionSpeakerIds(session);
    setSelectedSpeakerIds(initialSpeakerIds);

    // Merge any embedded speakers from session into speakers state
    if (Array.isArray(session.speakers) && session.speakers.length > 0) {
      setSpeakers((prev) => {
        const map = new Map<number, SpeakerOption>();
        prev.forEach((s) => map.set(Number(s.id), s));
        session.speakers!.forEach((sp: any) => {
          if (sp && sp.id !== undefined && !map.has(Number(sp.id))) {
            map.set(Number(sp.id), {
              id: Number(sp.id),
              speaker_id: sp.speaker_id,
              first_name: sp.first_name || sp.name || "",
              last_name: sp.last_name || "",
              speciality: sp.speciality,
              designation: sp.designation,
              institution: sp.institution,
              profile_image_url: sp.profile_image_url,
            });
          }
        });
        return Array.from(map.values());
      });
    }

    setCategory(session.category || DEFAULT_CATEGORY);
    setEventDate(session.event_date || "2027-01-01");
    setStartTime(session.start_time || "09:00:00");
    setEndTime(session.end_time || "10:00:00");
    setVenue(session.venue || "RK Hospital Conference Hall");
    setRoom(session.room || "Hall A");
    setTalks(session.talks !== undefined && session.talks !== null ? String(session.talks) : "");
    setDay(session.day !== undefined && session.day !== null ? String(session.day) : "");
    setDescription(session.description || "");
    setKeyLearningObjectives(session.key_learning_objectives || "");
    resetPdfField();
    setFormError(null);
    setIsModalOpen(true);
  };

  // Create or Update Session Submit Handler (POST /api/schedules)
  const handleSaveSessionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const titleTrimmed = title.trim();
    if (!titleTrimmed) {
      setFormError("Session title is required.");
      return;
    }

    const talksTrimmed = talks.trim();
    const dayTrimmed = day.trim();
    if (talksTrimmed && !(Number.isInteger(Number(talksTrimmed)) && Number(talksTrimmed) >= 0)) {
      setFormError("Talks must be a whole number of 0 or more.");
      return;
    }
    if (dayTrimmed && !(Number.isInteger(Number(dayTrimmed)) && Number(dayTrimmed) >= 1)) {
      setFormError("Day must be a whole number of 1 or more.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        id: editingSession ? editingSession.id : null,
        speaker_ids: selectedSpeakerIds,
        category,
        title: titleTrimmed,
        description: description.trim(),
        key_learning_objectives: keyLearningObjectives.trim(),
        event_date: eventDate,
        start_time: startTime.length === 5 ? `${startTime}:00` : startTime,
        end_time: endTime.length === 5 ? `${endTime}:00` : endTime,
        venue,
        room,
        talks: talksTrimmed === "" ? null : Number(talksTrimmed),
        day: dayTrimmed === "" ? null : Number(dayTrimmed),
        session_pdf: sessionPdf,
      };

      await createSession(payload);

      success(editingSession ? "Session schedule updated successfully!" : "Session schedule created successfully!");
      setIsModalOpen(false);
      fetchSessionsData(true);
    } catch (err: any) {
      console.error("Failed to save session schedule:", err);
      const msg = err?.message || "Failed to save session schedule.";
      setFormError(msg);
      toastError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Session Handler with SweetAlert2 confirmation
  const handleDeleteSession = async (session: SessionItem) => {
    const result = await Swal.fire({
      title: "Are you sure?",
      text: `Do you want to remove session: "${session.title}"?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#AA2D7B",
      cancelButtonColor: "#6B7280",
      confirmButtonText: "Yes, delete it",
      cancelButtonText: "Cancel",
      reverseButtons: true,
      customClass: {
        popup: "rounded-2xl dark:bg-gray-900 dark:text-white",
        title: "text-gray-900 dark:text-white font-bold text-base",
      },
    });

    if (!result.isConfirmed) {
      return;
    }

    try {
      await deleteSession(session.id);
      await Swal.fire({
        title: "Deleted!",
        text: `Session "${session.title}" has been deleted.`,
        icon: "success",
        confirmButtonColor: "#AA2D7B",
        timer: 1800,
        showConfirmButton: false,
      });
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      if (selectedSession?.id === session.id) {
        setIsDetailsModalOpen(false);
      }
    } catch (err: any) {
      Swal.fire({
        title: "Error!",
        text: err?.message || "Failed to delete session schedule.",
        icon: "error",
        confirmButtonColor: "#AA2D7B",
      });
    }
  };

  // Format time (e.g. 09:00:00 -> 09:00 AM)
  const formatTime = (timeStr?: string) => {
    if (!timeStr) return "";
    try {
      const [h, m] = timeStr.split(":");
      const hours = parseInt(h, 10);
      if (isNaN(hours)) return timeStr;
      const ampm = hours >= 12 ? "PM" : "AM";
      const formattedHours = hours % 12 || 12;
      return `${formattedHours.toString().padStart(2, "0")}:${m} ${ampm}`;
    } catch {
      return timeStr;
    }
  };

  // Unique Categories and Dates for filters
  const uniqueCategories = useMemo(() => {
    const set = new Set(sessions.map((s) => s.category).filter(Boolean));
    return Array.from(set).sort();
  }, [sessions]);

  const uniqueDates = useMemo(() => {
    const set = new Set(sessions.map((s) => s.event_date).filter(Boolean));
    return Array.from(set).sort();
  }, [sessions]);

  // Filtered Sessions
  const filteredSessions = useMemo(() => {
    const term = search.toLowerCase().trim();
    return sessions.filter((s) => {
      const spName = getSpeakerDisplayName(s).toLowerCase();
      const matchesSearch =
        !term ||
        (s.title && s.title.toLowerCase().includes(term)) ||
        (s.category && s.category.toLowerCase().includes(term)) ||
        (s.room && s.room.toLowerCase().includes(term)) ||
        (s.venue && s.venue.toLowerCase().includes(term)) ||
        String(s.id).includes(term) ||
        spName.includes(term);

      const matchesCategory = categoryFilter === "All" || s.category === categoryFilter;
      const matchesDate = dateFilter === "All" || s.event_date === dateFilter;

      return matchesSearch && matchesCategory && matchesDate;
    });
  }, [sessions, search, categoryFilter, dateFilter, getSpeakerDisplayName]);

  // Pagination
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Expanded description state (Read more / Show less)
  const [expandedSessionIds, setExpandedSessionIds] = useState<Set<number>>(new Set());

  const toggleExpandSession = (id: number) => {
    setExpandedSessionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter, dateFilter]);

  const paginatedSessions = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return filteredSessions.slice(startIndex, startIndex + pageSize);
  }, [filteredSessions, currentPage, pageSize]);

  // Statistics
  const stats = useMemo(() => {
    const total = sessions.length;
    const keynotes = sessions.filter((s) => getSessionSpeakerIds(s).length > 0).length;
    const categoriesCount = new Set(sessions.map((s) => s.category).filter(Boolean)).size;
    const daysCount = new Set(sessions.map((s) => s.event_date).filter(Boolean)).size;
    return { total, keynotes, categoriesCount, daysCount };
  }, [sessions]);

  return (
    <>
      <PageMeta
        title="Conference Sessions | Kaizen Con 2027"
        description="Schedule and Track Conference Sessions, Halls, and Keynote Lectures"
      />

      <AdminPageContainer
        title="scheduled "
        subtitle="Manage conference schedules, hall allocations, and keynote speaking slots."
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by title, speaker, room, venue, or category..."
        actionButton={
          <div className="flex flex-wrap items-center gap-2">
            {/* Filter by Category */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-[#AA2D7B]"
            >
              <option value="All">All Categories ({sessions.length})</option>
              {uniqueCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {/* Filter by Date */}
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-[#AA2D7B]"
            >
              <option value="All">All Dates</option>
              {uniqueDates.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>


            {/* Refresh Live API */}
            <button
              type="button"
              onClick={() => fetchSessionsData()}
              disabled={loading}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:text-[#AA2D7B] transition-colors"
              title="Refresh sessions from server"
            >
              <svg
                className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#AA2D7B]" : ""}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span className="hidden sm:inline">Refresh</span>
            </button>

            {/* Create Session Button */}
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#AA2D7B] hover:bg-[#D85A9A] rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Schedule Session</span>
            </button>
          </div>
        }
      >
        {/* Error Notification if any */}
        {apiError && (
          <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg text-amber-800 dark:text-amber-300 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg className="w-4 h-4 shrink-0 text-amber-600" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <span>{apiError}</span>
            </div>
            <button
              onClick={() => fetchSessionsData()}
              className="px-2 py-1 bg-amber-200 dark:bg-amber-800 hover:bg-amber-300 rounded font-semibold text-[11px] transition-colors"
            >
              Retry
            </button>
          </div>
        )}


        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div className="p-3 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700/60 shadow-2xs">
            <div className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Total Schedule </div>
            <div className="text-xl font-black text-gray-900 dark:text-white mt-1">{stats.total}</div>
          </div>
          <div className="p-3 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700/60 shadow-2xs">
            <div className="text-[11px] font-medium text-[#AA2D7B] uppercase tracking-wider">Speaker Schedule </div>
            <div className="text-xl font-black text-[#AA2D7B] mt-1">{stats.keynotes}</div>
          </div>
          <div className="p-3 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700/60 shadow-2xs">
            <div className="text-[11px] font-medium text-purple-600 dark:text-purple-400 uppercase tracking-wider">Tracks / Specialties</div>
            <div className="text-xl font-black text-purple-600 dark:text-purple-400 mt-1">{stats.categoriesCount}</div>
          </div>
          <div className="p-3 bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700/60 shadow-2xs">
            <div className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Event Days</div>
            <div className="text-xl font-black text-gray-700 dark:text-gray-300 mt-1">{stats.daysCount}</div>
          </div>
        </div>

        {/* Sessions Table */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 text-gray-400 text-xs">
            <svg className="w-8 h-8 text-[#AA2D7B] animate-spin mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span>Loading sessions from schedules API...</span>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-gray-800/40 rounded-xl border border-gray-200 dark:border-gray-800 p-8">
            <div className="w-12 h-12 rounded-full bg-pink-100 dark:bg-pink-950/60 text-[#AA2D7B] flex items-center justify-center mx-auto mb-3">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            </div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">No sessions match your search</h3>
            <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
              Try adjusting your search criteria or schedule a new session using the button above.
            </p>
            <button
              onClick={() => {
                setSearch("");
                setCategoryFilter("All");
                setDateFilter("All");
              }}
              className="mt-3 px-3 py-1.5 text-xs text-[#AA2D7B] hover:underline font-semibold"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 text-gray-500 font-semibold uppercase tracking-wider text-[11px] bg-gray-50/80 dark:bg-gray-800/60">
                  <th className="py-3 px-4 w-72 min-w-[240px] max-w-[300px]">Session Details</th>
                  <th className="py-3 px-4 w-60 min-w-[200px] max-w-[250px]">Speaker</th>
                  <th className="py-3 px-4 w-44 min-w-[160px] whitespace-nowrap">Schedule & Venue</th>
                  <th className="py-3 px-4 w-24 text-center whitespace-nowrap">Day</th>
                  <th className="py-3 px-4 w-24 text-center whitespace-nowrap">Talks</th>
                  <th className="py-3 px-4 w-36 min-w-[120px] whitespace-nowrap">Category</th>
                  <th className="py-3 px-4 w-44 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800/70">
                {paginatedSessions.map((session) => {
                  const isBreak = session.category?.toLowerCase() === "break";
                  const speakerIds = getSessionSpeakerIds(session);
                  const primarySpeaker =
                    (Array.isArray(session.speakers) && session.speakers[0]) ||
                    (speakerIds.length > 0 ? getSpeakerInfo(speakerIds[0]) : null);
                  const displayName = getSpeakerDisplayName(session);
                  const avatarInitial = (
                    primarySpeaker?.first_name?.replace(/^dr\.?\s+/i, "") ||
                    displayName?.replace(/^dr\.?\s+/i, "") ||
                    "S"
                  ).charAt(0).toUpperCase();

                  return (
                    <tr
                      key={session.id}
                      className="hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors"
                    >
                      {/* Session Title & Description */}
                      <td className="py-3.5 px-4 w-72 min-w-[240px] max-w-[300px] align-top">
                        <div
                          className="font-bold text-gray-900 dark:text-gray-100 whitespace-normal break-words leading-snug hover:text-[#AA2D7B] cursor-pointer text-sm"
                          onClick={() => handleViewSessionById(session)}
                        >
                          {session.title}
                        </div>
                        {session.description && (
                          <div className="text-[11.5px] text-gray-500 dark:text-gray-400 mt-1">
                            {expandedSessionIds.has(session.id) ? (
                              <div
                                className="whitespace-normal break-words leading-relaxed [&_b]:font-semibold [&_strong]:font-semibold [&_b]:text-gray-800 dark:[&_b]:text-gray-200 [&_strong]:text-gray-800 dark:[&_strong]:text-gray-200"
                                dangerouslySetInnerHTML={{
                                  __html: toSafeDescriptionHtml(session.description),
                                }}
                              />
                            ) : (
                              <div
                                className="line-clamp-1 [&_b]:font-semibold [&_strong]:font-semibold [&_b]:text-gray-700 dark:[&_b]:text-gray-300"
                                dangerouslySetInnerHTML={{
                                  __html: toSafeDescriptionHtml(session.description, { inline: true }),
                                }}
                              />
                            )}
                            {stripDescriptionHtml(session.description).length > 55 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpandSession(session.id);
                                }}
                                className="mt-1 text-[11px] font-semibold text-[#AA2D7B] hover:text-[#D85A9A] hover:underline inline-flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                {expandedSessionIds.has(session.id) ? (
                                  <>
                                    <span>Show less</span>
                                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                                    </svg>
                                  </>
                                ) : (
                                  <>
                                    <span>Read more</span>
                                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                                    </svg>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        )}
                        <span className="font-mono text-[10px] text-gray-400 mt-1 block">
                          ID: #{session.id}
                        </span>
                      </td>

                      {/* Speaker Name */}
                      <td className="py-3.5 px-4 w-60 min-w-[200px] max-w-[250px] align-top">
                        <div className="flex items-start gap-2.5">
                          <div
                            className={`w-7 h-7 rounded-full text-white flex items-center justify-center font-bold text-[10px] uppercase shrink-0 mt-0.5 ${
                              isBreak
                                ? "bg-amber-500"
                                : "bg-gradient-to-tr from-[#55355E] to-[#AA2D7B]"
                            }`}
                          >
                            {isBreak ? "☕" : avatarInitial}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-gray-800 dark:text-gray-200 text-xs leading-snug whitespace-normal break-words">
                              {displayName}
                            </div>
                            {!isBreak && primarySpeaker && (primarySpeaker.speciality || primarySpeaker.designation) && (
                              <div className="text-[10px] text-gray-400 mt-0.5 truncate">
                                {primarySpeaker.speciality || primarySpeaker.designation}
                              </div>
                            )}
                            {!isBreak && speakerIds.length > 1 && (
                              <span className="inline-block mt-1 text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                                {speakerIds.length} Presenters
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Time & Venue */}
                      <td className="py-3.5 px-4 w-44 min-w-[160px] whitespace-nowrap align-top">
                        <div className="font-semibold text-gray-800 dark:text-gray-200">
                          {formatTime(session.start_time)} - {formatTime(session.end_time)}
                        </div>
                        <div className="text-[11px] text-[#AA2D7B] font-medium flex items-center gap-1 mt-0.5">
                          <span>{session.room || "Hall A"}</span>
                          <span>•</span>
                          <span className="text-gray-500">{session.event_date}</span>
                        </div>
                      </td>

                      {/* Day */}
                      <td className="py-3.5 px-4 w-24 text-center whitespace-nowrap align-top">
                        {session.day !== undefined && session.day !== null ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                            Day {session.day}
                          </span>
                        ) : (
                          <span className="text-gray-400 dark:text-gray-500 font-semibold text-xs">—</span>
                        )}
                      </td>

                      {/* Talks */}
                      <td className="py-3.5 px-4 w-24 text-center whitespace-nowrap align-top font-semibold text-gray-800 dark:text-gray-200">
                        {session.talks !== undefined && session.talks !== null ? session.talks : (
                          <span className="text-gray-400 dark:text-gray-500 text-xs">—</span>
                        )}
                      </td>

                      {/* Category */}
                      <td className="py-3.5 px-4 w-36 min-w-[120px] whitespace-nowrap align-top">
                        {session.category && session.category.trim() ? (
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              isBreak
                                ? "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300"
                                : "bg-[#faedf5] text-[#55355E] dark:bg-[#55355E]/40 dark:text-[#f5d8e9] border border-[#AA2D7B]/20"
                            }`}
                          >
                            {session.category}
                          </span>
                        ) : (
                          <span className="text-gray-400 dark:text-gray-500 font-semibold text-xs">—</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 w-44 text-center whitespace-nowrap align-top">
                        <div className="inline-flex items-center gap-1.5 justify-center">
                          <button
                            type="button"
                            onClick={() => handleViewSessionById(session)}
                            className="p-1.5 text-xs font-semibold text-[#AA2D7B] dark:text-[#D85A9A] bg-[#faedf5]/70 hover:bg-[#faedf5] dark:bg-pink-950/40 dark:hover:bg-pink-900/50 rounded-lg border border-[#AA2D7B]/20 dark:border-[#AA2D7B]/40 transition-colors cursor-pointer inline-flex items-center justify-center"
                            data-tooltip="View Details"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                              <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(session)}
                            className="p-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg border border-blue-200 dark:border-blue-800 transition-colors cursor-pointer inline-flex items-center justify-center"
                            data-tooltip="Edit Session"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                              <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`/schedules/feedback/${encodeURIComponent(String(session.id))}`)}
                            className="p-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-lg border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer inline-flex items-center justify-center"
                            data-tooltip="View Feedback"
                            aria-label={`View feedback for session #${session.id}`}
                          >
                            <FeedbackIcon className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setOtpSession(session)}
                            className="p-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg border border-amber-200 dark:border-amber-800 transition-colors cursor-pointer inline-flex items-center justify-center"
                            data-tooltip="Attendance Code"
                            aria-label={`Generate attendance code for session #${session.id}`}
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSession(session)}
                            className="p-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-lg border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer inline-flex items-center justify-center"
                            data-tooltip="Delete Session"
                          >
                            <svg className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                              <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                              <line x1="10" y1="11" x2="10" y2="17" />
                              <line x1="14" y1="11" x2="14" y2="17" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Pagination Controls Bar */}
            <TablePagination
              currentPage={currentPage}
              totalItems={filteredSessions.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setCurrentPage(1);
              }}
              itemName="sessions"
            />
          </div>
        )}
      </AdminPageContainer>

    
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 md:p-8 bg-black/60 backdrop-blur-xs animate-fadeIn overflow-y-auto">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl w-full sm:max-w-xl md:max-w-3xl lg:max-w-5xl xl:max-w-6xl h-[92vh] sm:h-[88vh] md:h-[86vh] max-h-[920px] min-h-[580px] flex flex-col overflow-hidden animate-scaleIn my-auto transition-all">
            <div className="flex items-center justify-between px-6 sm:px-8 py-4 sm:py-5 border-b border-gray-200 dark:border-gray-800 bg-[#faedf5]/70 dark:bg-gray-800/90 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#AA2D7B]/10 text-[#AA2D7B] flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-base sm:text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <span>{editingSession ? "Edit Session Schedule" : "Schedule New Session"}</span>
                
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Configure session timings, hall assignment, and single or multiple presenters
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-9 h-9 rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center text-lg transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveSessionSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs sm:text-sm">
              <div className="p-6 sm:p-8 space-y-5 sm:space-y-6 overflow-y-auto flex-1">
                {formError && (
                  <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 text-rose-800 dark:text-rose-300 text-xs sm:text-sm">
                    {formError}
                  </div>
                )}

                {/* Section 1: Title */}
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                    Session Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Preventive Cardiology in Modern Practice"
                    className="w-full px-4 py-3 text-xs sm:text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[#AA2D7B] focus:ring-2 focus:ring-[#AA2D7B]/20 transition-all shadow-2xs"
                  />
                </div>

                {/* Section 2: Presenter & Category in 2 columns on tablet/laptop */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
                  <div>
                    <MultiSelectSpeakers
                      speakers={speakers}
                      selectedIds={selectedSpeakerIds}
                      onChange={setSelectedSpeakerIds}
                      placeholder="None / Break Session (Select presenters...)"
                      label="Presenter / Speaker(s)"
                    />
                  </div>

                  <div>
                    <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                      Category / Track *
                    </label>
                    <input
                      type="text"
                      required
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="e.g. Cardiology, Neurology, Break"
                      className="w-full px-4 py-2.5 text-xs sm:text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[#AA2D7B] focus:ring-2 focus:ring-[#AA2D7B]/20 transition-all shadow-2xs min-h-[42px]"
                    />
                  </div>
                </div>

                {/* Section 3: Date & Times in 3 columns */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 sm:gap-6">
                  <div>
                    <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                      Event Date *
                    </label>
                    <DatePicker
                      value={eventDate}
                      onChange={setEventDate}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                      Start Time *
                    </label>
                    <TimePicker
                      value={startTime}
                      onChange={setStartTime}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                      End Time *
                    </label>
                    <TimePicker
                      value={endTime}
                      onChange={setEndTime}
                      required
                    />
                  </div>
                </div>

                {/* Section 4: Venue & Room in 2 columns */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
                  <div>
                    <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                      Venue
                    </label>
                    <input
                      type="text"
                      value={venue}
                      onChange={(e) => setVenue(e.target.value)}
                      placeholder="e.g. RK Hospital Conference Hall"
                      className="w-full px-4 py-2.5 text-xs sm:text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[#AA2D7B] focus:ring-2 focus:ring-[#AA2D7B]/20 transition-all shadow-2xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                      Room / Hall
                    </label>
                    <input
                      type="text"
                      value={room}
                      onChange={(e) => setRoom(e.target.value)}
                      placeholder="e.g. Hall A, Main Auditorium"
                      className="w-full px-4 py-2.5 text-xs sm:text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[#AA2D7B] focus:ring-2 focus:ring-[#AA2D7B]/20 transition-all shadow-2xs"
                    />
                  </div>
                </div>

                {/* Section 4b: Day & Talks */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
                  <div>
                    <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                      Conference Day
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={day}
                      onChange={(e) => setDay(e.target.value)}
                      placeholder="e.g. 1"
                      className="w-full px-4 py-2.5 text-xs sm:text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[#AA2D7B] focus:ring-2 focus:ring-[#AA2D7B]/20 transition-all shadow-2xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                      Number of Talks
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={talks}
                      onChange={(e) => setTalks(e.target.value)}
                      placeholder="e.g. 5"
                      className="w-full px-4 py-2.5 text-xs sm:text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:border-[#AA2D7B] focus:ring-2 focus:ring-[#AA2D7B]/20 transition-all shadow-2xs"
                    />
                  </div>
                </div>

                {/* Section 5: Description with more height */}
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                    Description & Agenda Notes
                  </label>
                  <RichTextEditor
                    value={description}
                    onChange={setDescription}
                    placeholder="Provide details, key topics, presentation outline, or instructions for attendees..."
                  />
                </div>

                {/* Section 5b: Key Learning Objectives (one per line) */}
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                    Key Learning Objectives{" "}
                    <span className="font-normal text-gray-400">(optional, one per line)</span>
                  </label>
                  <textarea
                    value={keyLearningObjectives}
                    onChange={(e) => setKeyLearningObjectives(e.target.value)}
                    rows={4}
                    placeholder={"Review clinical evidence and indications\nIdentify patient safety guidelines\nInteractive Q&A with faculty"}
                    className="w-full rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-3 text-sm text-gray-800 dark:text-white/90 placeholder:text-gray-400 focus:border-brand-300 focus:outline-none focus:ring-3 focus:ring-brand-500/10 resize-y"
                  />
                </div>

                {/* Section 6: Session PDF (optional, multipart field `session_pdf`) */}
                <div>
                  <label htmlFor="session-pdf" className="block text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                    Session PDF <span className="font-normal text-gray-400">(optional, PDF only, max 25 MB)</span>
                  </label>

                  {editingSession?.session_pdf && !sessionPdf && (
                    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                      <span>Current file:</span>
                      <a
                        href={sessionPdfUrl(editingSession.session_pdf) || undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#AA2D7B] hover:underline break-all"
                      >
                        {editingSession.session_pdf.split("/").pop()}
                      </a>
                      <span className="text-gray-400">— choose a new PDF to replace it.</span>
                    </div>
                  )}

                  {sessionPdf ? (
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5 border border-[#AA2D7B]/30 bg-[#faedf5]/50 dark:bg-[#55355E]/20 rounded-xl min-h-[42px]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#AA2D7B] text-white">PDF</span>
                        <span className="text-xs sm:text-sm font-medium text-gray-800 dark:text-gray-100 truncate" title={sessionPdf.name}>
                          {sessionPdf.name}
                        </span>
                        <span className="shrink-0 text-[11px] text-gray-500">{formatFileSize(sessionPdf.size)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={resetPdfField}
                        disabled={isSubmitting}
                        className="shrink-0 text-xs font-semibold text-gray-500 hover:text-rose-600 cursor-pointer disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <label
                      htmlFor="session-pdf"
                      className="flex items-center gap-3 px-4 py-2.5 border border-dashed border-gray-300 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-800 hover:border-[#AA2D7B] hover:bg-[#faedf5]/30 transition-colors cursor-pointer min-h-[42px]"
                    >
                      <span className="shrink-0 px-3 py-1 rounded-lg text-xs font-semibold border border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-700">
                        Choose File
                      </span>
                      <span className="text-xs sm:text-sm text-gray-400">No file chosen</span>
                    </label>
                  )}
                  <input
                    id="session-pdf"
                    ref={pdfInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={handlePdfChange}
                    disabled={isSubmitting}
                    className="sr-only"
                  />
                  {pdfError && <p className="mt-1.5 text-xs text-rose-600">{pdfError}</p>}
                </div>
              </div>

              {/* Actions Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-6 sm:px-8 py-4 border-t border-gray-200 dark:border-gray-800 shrink-0 bg-gray-50/90 dark:bg-gray-900/90">
                <div className="text-xs text-gray-500 hidden sm:flex items-center gap-2">
                
                
                </div>
                <div className="flex items-center gap-3 ml-auto">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    disabled={isSubmitting}
                    className="px-5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-7 py-2.5 rounded-xl bg-[#AA2D7B] hover:bg-[#D85A9A] text-white font-semibold text-xs sm:text-sm shadow-xs transition-colors flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmitting ? "Saving..." : editingSession ? "Update Schedule" : "Schedule Session"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW SESSION BY ID MODAL */}
      {isDetailsModalOpen && selectedSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 md:p-8 bg-black/60 backdrop-blur-xs animate-fadeIn overflow-y-auto">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl w-full max-w-xl md:max-w-3xl lg:max-w-4xl xl:max-w-5xl h-auto min-h-[460px] md:min-h-[520px] max-h-[92vh] lg:max-h-[88vh] flex flex-col overflow-hidden animate-scaleIn my-auto transition-all">
            <div className="flex items-center justify-between px-6 sm:px-8 py-4 sm:py-5 border-b border-gray-200 dark:border-gray-800 bg-[#55355E] text-white shrink-0">
              <div>
              
                <h3 className="text-base sm:text-lg font-bold text-white mt-0.5 line-clamp-1">
                  {selectedSession.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailsModalOpen(false)}
                className="w-7 h-7 rounded-lg text-white/80 hover:text-white hover:bg-white/10 flex items-center justify-center text-sm transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-3.5 text-xs overflow-y-auto flex-1 min-h-0">
              {isLoadingDetails && (
                <div className="flex items-center gap-2 p-2 bg-pink-50 dark:bg-gray-800 rounded-lg text-xs text-[#AA2D7B]">
                  <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  <span>Loading fresh schedule details from API...</span>
                </div>
              )}

              {/* 2-Column Info Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Presenter / Speaker</span>
                  <div className="font-bold text-gray-900 dark:text-gray-100 text-sm mt-0.5">
                    {getSpeakerDisplayName(selectedSession)}
                  </div>
                  {Array.isArray(selectedSession.speakers) && selectedSession.speakers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {selectedSession.speakers.map((sp: any, idx: number) => (
                        <span
                          key={sp.id || idx}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#faedf5] text-[#AA2D7B] dark:bg-[#55355E]/40 dark:text-[#f0c3df] border border-[#AA2D7B]/20"
                        >
                          {formatSpeakerName(sp)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Category / Specialty</span>
                  <div className="font-bold text-[#AA2D7B] text-sm mt-0.5">
                    {selectedSession.category && selectedSession.category.trim() ? selectedSession.category : "—"}
                  </div>
                </div>

                <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Event Date & Time</span>
                  <div className="font-semibold text-gray-800 dark:text-gray-200 text-xs mt-0.5">
                    {selectedSession.event_date} • {formatTime(selectedSession.start_time)} - {formatTime(selectedSession.end_time)}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700">
                    <span className="text-[10px] text-gray-400 uppercase font-semibold">Day</span>
                    <div className="font-semibold text-gray-800 dark:text-gray-200 text-xs mt-0.5">
                      {selectedSession.day !== undefined && selectedSession.day !== null ? `Day ${selectedSession.day}` : "—"}
                    </div>
                  </div>
                  <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700">
                    <span className="text-[10px] text-gray-400 uppercase font-semibold">Talks</span>
                    <div className="font-semibold text-gray-800 dark:text-gray-200 text-xs mt-0.5">
                      {selectedSession.talks !== undefined && selectedSession.talks !== null ? selectedSession.talks : "—"}
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Venue & Hall</span>
                  <div className="font-medium text-gray-700 dark:text-gray-300 text-xs mt-0.5">
                    {selectedSession.room} — {selectedSession.venue}
                  </div>
                </div>

                <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Session PDF</span>
                  <div className="text-xs mt-0.5">
                    {sessionPdfUrl(selectedSession.session_pdf) ? (
                      <a
                        href={sessionPdfUrl(selectedSession.session_pdf)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#AA2D7B] hover:underline break-all"
                      >
                        View PDF
                      </a>
                    ) : (
                      <span className="text-gray-400">—</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Description */}
              {selectedSession.description && (
                <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Description</span>
                  <p
                    className="text-gray-700 dark:text-gray-300 mt-1 leading-relaxed [&_b]:font-semibold [&_strong]:font-semibold"
                    dangerouslySetInnerHTML={{ __html: toSafeDescriptionHtml(selectedSession.description) }}
                  />
                </div>
              )}

              {/* Key Learning Objectives */}
              {selectedSession.key_learning_objectives && (
                <div className="p-3 bg-gray-50 dark:bg-gray-800/60 rounded-xl border border-gray-200 dark:border-gray-700">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold">Key Learning Objectives</span>
                  <p className="text-gray-700 dark:text-gray-300 mt-1 leading-relaxed whitespace-pre-line">
                    {selectedSession.key_learning_objectives}
                  </p>
                </div>
              )}

              {/* Controls */}
              <div className="flex items-center justify-between px-5 py-3 sm:px-6 sm:py-3.5 border-t border-gray-200 dark:border-gray-800 shrink-0 bg-gray-50/80 dark:bg-gray-900/80">
                <button
                  type="button"
                  onClick={() => {
                    setIsDetailsModalOpen(false);
                    handleOpenEditModal(selectedSession);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-[#55355E] hover:bg-[#6c4377] text-white font-semibold transition-colors cursor-pointer text-xs"
                >
                  Edit Schedule
                </button>

                <button
                  type="button"
                  onClick={() => setIsDetailsModalOpen(false)}
                  className="px-4 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 font-medium cursor-pointer text-xs"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Attendance Code (OTP) Modal */}
      {otpSession && (
        <AttendanceOtpModal
          session={{ id: otpSession.id, title: otpSession.title }}
          onClose={() => setOtpSession(null)}
        />
      )}
    </>
  );
}
