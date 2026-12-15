import React, { useState, useEffect, useCallback, useMemo } from "react";
import PageMeta from "../../components/common/PageMeta";
import { AdminPageContainer } from "../../components/common/AdminPageContainer";
import { TablePagination } from "../../components/common/TablePagination";
import { useToast } from "../../context/ToastContext";
import {
  getSessions,
  getEvidenceMatrix,
  saveEvidenceMatrix,
  clearEvidenceMatrix,
} from "../../api/ApiPath";
import { TrashCanIcon } from "../../icons/conferenceIcons";

type FieldKey =
  | "quality_of_evidence"
  | "clinical_outcome_advantage"
  | "technical_advantage"
  | "patient_selection"
  | "current_evidence_position";

const FIELDS: { key: FieldKey; label: string; options: readonly string[] }[] = [
  {
    key: "quality_of_evidence",
    label: "Quality of Evidence",
    options: ["High", "Moderate", "Low"],
  },
  {
    key: "clinical_outcome_advantage",
    label: "Clinical Outcome Advantage",
    options: ["Demonstrated", "Possible", "Not demonstrated"],
  },
  {
    key: "technical_advantage",
    label: "Technical Advantage",
    options: ["Major", "Moderate", "Minimal"],
  },
  {
    key: "patient_selection",
    label: "Patient Selection",
    options: ["Routine", "Selected", "Highly selected"],
  },
  {
    key: "current_evidence_position",
    label: "Current Evidence Position",
    options: ["Supported", "Selective", "Equivalent options", "Evidence insufficient"],
  },
];

type Matrix = Record<FieldKey, string>;

interface ScheduleRow extends Matrix {
  schedule_id: number;
  title: string;
  date?: string;
  start_time?: string;
  end_time?: string;
}

const EMPTY_MATRIX: Matrix = {
  quality_of_evidence: "",
  clinical_outcome_advantage: "",
  technical_advantage: "",
  patient_selection: "",
  current_evidence_position: "",
};

/** API values may be null, numbers or strings: always work with a string. */
const toText = (v: unknown) => (v === null || v === undefined ? "" : String(v));

const filledCount = (row: Matrix) => FIELDS.filter((f) => toText(row[f.key]).trim()).length;

/** Pick the five evidence fields out of an API item. */
const matrixFrom = (m: any): Matrix => {
  const out = { ...EMPTY_MATRIX };
  FIELDS.forEach((f) => (out[f.key] = toText(m?.[f.key])));
  return out;
};

const formatWhen = (row: ScheduleRow) => {
  const parts: string[] = [];
  if (row.date) {
    const d = new Date(row.date);
    parts.push(Number.isNaN(d.getTime()) ? row.date : d.toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" }));
  }
  if (row.start_time) parts.push(`${row.start_time.slice(0, 5)}${row.end_time ? `–${row.end_time.slice(0, 5)}` : ""}`);
  return parts.join(" · ");
};

export default function EvidenceMatrixPage() {
  const { success, error: toastError } = useToast();

  const [rows, setRows] = useState<ScheduleRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [fillFilter, setFillFilter] = useState<"all" | "filled" | "partial" | "empty">("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  // Edit modal
  const [editing, setEditing] = useState<ScheduleRow | null>(null);
  const [form, setForm] = useState<Matrix>(EMPTY_MATRIX);
  const [isSaving, setIsSaving] = useState(false);
  const [isFetchingRow, setIsFetchingRow] = useState(false);

  // Clear modal
  const [clearing, setClearing] = useState<ScheduleRow | null>(null);
  const [isClearing, setIsClearing] = useState(false);

  /**
   * Evidence matrix (GET /api/schedules/evidence-matrix) + schedule list (GET /api/schedules).
   * The schedule list adds date/time and makes sure schedules without a matrix still appear.
   */
  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [matrixRes, schedulesRes] = await Promise.allSettled([getEvidenceMatrix(), getSessions()]);
      if (matrixRes.status === "rejected") throw matrixRes.reason;

      const byId = new Map<number, ScheduleRow>();

      if (schedulesRes.status === "fulfilled" && Array.isArray(schedulesRes.value)) {
        schedulesRes.value.forEach((s: any) => {
          const id = Number(s?.id ?? s?.schedule_id);
          if (!id) return;
          byId.set(id, {
            ...EMPTY_MATRIX,
            schedule_id: id,
            title: s?.title || s?.session_title || `Schedule #${id}`,
            date: s?.date || s?.session_date,
            start_time: s?.start_time,
            end_time: s?.end_time,
          });
        });
      }

      (matrixRes.value as any[]).forEach((m: any) => {
        const id = Number(m?.schedule_id ?? m?.id);
        if (!id) return;
        const prev = byId.get(id);
        const next: ScheduleRow = {
          ...(prev || { ...EMPTY_MATRIX, schedule_id: id, title: `Schedule #${id}` }),
          title: m?.title || prev?.title || `Schedule #${id}`,
        };
        byId.set(id, { ...next, ...matrixFrom(m) });
      });

      const list = Array.from(byId.values()).sort((a, b) => {
        const ka = `${a.date || ""} ${a.start_time || ""}`;
        const kb = `${b.date || ""} ${b.start_time || ""}`;
        return ka === kb ? a.schedule_id - b.schedule_id : ka.localeCompare(kb);
      });
      setRows(list);
    } catch (err: any) {
      console.error("Failed to load evidence matrix:", err);
      setLoadError(err?.message || "Failed to load evidence matrix.");
      setRows([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => setCurrentPage(1), [search, fillFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const n = filledCount(r);
      if (fillFilter === "filled" && n !== FIELDS.length) return false;
      if (fillFilter === "partial" && (n === 0 || n === FIELDS.length)) return false;
      if (fillFilter === "empty" && n !== 0) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        String(r.schedule_id).includes(q) ||
        FIELDS.some((f) => toText(r[f.key]).toLowerCase().includes(q))
      );
    });
  }, [rows, search, fillFilter]);

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  const stats = useMemo(() => {
    const complete = rows.filter((r) => filledCount(r) === FIELDS.length).length;
    const empty = rows.filter((r) => filledCount(r) === 0).length;
    return { total: rows.length, complete, partial: rows.length - complete - empty, empty };
  }, [rows]);

  /** Replace one row's evidence fields with what the server returned. */
  const applyRowMatrix = (scheduleId: number, matrix: Matrix) =>
    setRows((prev) => prev.map((r) => (r.schedule_id === scheduleId ? { ...r, ...matrix } : r)));

  /**
   * Open the edit modal pre-filled with the row's values, then load the latest
   * values of that schedule (GET ?id=) so the form always shows what is stored.
   */
  const openEdit = async (row: ScheduleRow) => {
    setEditing(row);
    setForm(matrixFrom(row));
    setIsFetchingRow(true);
    try {
      const results = await getEvidenceMatrix(row.schedule_id);
      const item = (results as any[]).find((m) => Number(m?.schedule_id ?? m?.id) === row.schedule_id) ?? results?.[0];
      if (item) {
        const fresh = matrixFrom(item);
        setForm(fresh);
        setEditing((cur) => (cur && cur.schedule_id === row.schedule_id ? { ...cur, ...fresh } : cur));
        applyRowMatrix(row.schedule_id, fresh);
      }
    } catch (err: any) {
      console.error("Failed to load evidence for schedule:", err);
      toastError(err?.message || "Could not load the latest evidence; showing the list values.");
    } finally {
      setIsFetchingRow(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || isSaving || isFetchingRow) return;

    const values = { ...EMPTY_MATRIX };
    FIELDS.forEach((f) => (values[f.key] = toText(form[f.key]).trim()));
    const unchanged = FIELDS.every((f) => values[f.key] === toText(editing[f.key]).trim());
    if (unchanged) {
      setEditing(null);
      return;
    }

    setIsSaving(true);
    try {
      // Send all five fields so the stored matrix matches the form exactly (empty = cleared).
      await saveEvidenceMatrix(editing.schedule_id, values);

      // Read the row back so the list shows what the server actually stored.
      let stored: Matrix = values;
      try {
        const results = await getEvidenceMatrix(editing.schedule_id);
        const item =
          (results as any[]).find((m) => Number(m?.schedule_id ?? m?.id) === editing.schedule_id) ?? results?.[0];
        if (item) stored = matrixFrom(item);
      } catch {
        /* keep the values just sent */
      }
      applyRowMatrix(editing.schedule_id, stored);
      success(`Evidence matrix saved for "${editing.title}".`);
      setEditing(null);
    } catch (err: any) {
      console.error("Save evidence matrix failed:", err);
      toastError(err?.message || "Failed to save evidence matrix.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearConfirm = async () => {
    if (!clearing || isClearing) return;
    setIsClearing(true);
    try {
      await clearEvidenceMatrix(clearing.schedule_id);
      applyRowMatrix(clearing.schedule_id, EMPTY_MATRIX);
      success(`Evidence matrix cleared for "${clearing.title}".`);
      setClearing(null);
    } catch (err: any) {
      console.error("Clear evidence matrix failed:", err);
      toastError(err?.message || "Failed to clear evidence matrix.");
    } finally {
      setIsClearing(false);
    }
  };

  const toggleExpanded = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <PageMeta title="Evidence Matrix | KaizenCon Admin" description="Manage the evidence matrix for each conference schedule." />

      <AdminPageContainer
        title="Evidence Matrix"
        subtitle="Quality of evidence, outcome and technical advantage, patient selection and current position for each schedule."
        actionButton={
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/60 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60"
          >
            <svg className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2" />
            </svg>
            Refresh
          </button>
        }
      >
        {/* Metric cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mb-6">
          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-2xs">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Schedules</span>
            <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{stats.total}</p>
          </div>
          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/50 shadow-2xs">
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Complete</span>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{stats.complete}</p>
            <span className="text-[11px] text-gray-400">All 5 fields filled</span>
          </div>
          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-amber-200 dark:border-amber-900/50 shadow-2xs">
            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Partial</span>
            <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{stats.partial}</p>
            <span className="text-[11px] text-gray-400">Some fields missing</span>
          </div>
          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-2xs">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Not Started</span>
            <p className="text-2xl font-bold text-gray-700 dark:text-gray-300 mt-1">{stats.empty}</p>
            <span className="text-[11px] text-gray-400">No evidence yet</span>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-gray-50/70 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-800 rounded-xl p-3.5 mb-5 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Search schedule title, ID or evidence text..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-800 dark:text-gray-200 outline-none focus:border-[#AA2D7B]"
            />
          </div>
          <div className="inline-flex p-0.5 bg-gray-200 dark:bg-gray-800 rounded-lg text-xs font-medium">
            {[
              { id: "all", label: "All" },
              { id: "filled", label: "Complete" },
              { id: "partial", label: "Partial" },
              { id: "empty", label: "Not Started" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFillFilter(opt.id as any)}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  fillFilter === opt.id
                    ? "bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-2xs font-semibold"
                    : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-2xs">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800 text-left text-xs">
            <thead className="bg-gray-50/80 dark:bg-gray-800/50 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 w-12 text-center">#</th>
                <th className="px-4 py-3 min-w-[280px]">Schedule</th>
                <th className="px-4 py-3">Completion</th>
                <th className="px-4 py-3 min-w-[320px]">Current Evidence Position</th>
                <th className="px-4 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-5 h-5 border-2 border-[#AA2D7B] border-t-transparent rounded-full animate-spin" />
                      <span>Loading evidence matrix...</span>
                    </div>
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center">
                    <p className="text-red-600 dark:text-red-400 font-semibold">{loadError}</p>
                    <button type="button" onClick={loadData} className="mt-2 text-xs font-bold underline text-gray-600 dark:text-gray-300">
                      Try again
                    </button>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                    <p className="font-semibold text-gray-700 dark:text-gray-300">No schedules found.</p>
                  </td>
                </tr>
              ) : (
                paginated.map((row, idx) => {
                  const n = filledCount(row);
                  const isOpen = expanded.has(row.schedule_id);
                  const when = formatWhen(row);
                  const barColor = n === FIELDS.length ? "bg-emerald-500" : n === 0 ? "bg-gray-300 dark:bg-gray-600" : "bg-amber-500";
                  return (
                    <React.Fragment key={row.schedule_id}>
                      <tr className="hover:bg-gray-50/60 dark:hover:bg-gray-800/40 transition-colors">
                        <td className="px-4 py-3 align-top text-center font-semibold text-gray-500 dark:text-gray-400">
                          {(currentPage - 1) * pageSize + idx + 1}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <button
                            type="button"
                            onClick={() => toggleExpanded(row.schedule_id)}
                            className="flex items-start gap-2 text-left group"
                            title={isOpen ? "Hide details" : "Show all fields"}
                          >
                            <svg
                              className={`w-3.5 h-3.5 mt-0.5 shrink-0 text-gray-400 transition-transform ${isOpen ? "rotate-90" : ""}`}
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.5"
                            >
                              <path d="m9 18 6-6-6-6" />
                            </svg>
                            <span>
                              <span className="block text-sm font-semibold text-gray-900 dark:text-white leading-snug group-hover:text-[#AA2D7B]">
                                {row.title}
                              </span>
                              <span className="text-[10px] text-gray-400 font-mono mt-1 block">
                                ID: {row.schedule_id}
                                {when ? ` · ${when}` : ""}
                              </span>
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3 align-top whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <div className="w-20 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                              <div className={`h-full ${barColor}`} style={{ width: `${(n / FIELDS.length) * 100}%` }} />
                            </div>
                            <span className="font-semibold text-gray-600 dark:text-gray-300">
                              {n}/{FIELDS.length}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top text-gray-700 dark:text-gray-300">
                          {row.current_evidence_position ? (
                            <p className="line-clamp-2 leading-relaxed">{row.current_evidence_position}</p>
                          ) : (
                            <span className="italic text-gray-400">Not set</span>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              className="p-1.5 text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 rounded-lg border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer"
                              data-tooltip={n === 0 ? "Add Evidence" : "Edit Evidence"}
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() => setClearing(row)}
                              disabled={n === 0}
                              aria-disabled={n === 0}
                              className={`p-1.5 rounded-lg border transition-colors ${
                                n === 0
                                  ? "text-gray-400 dark:text-gray-500 bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700 cursor-not-allowed"
                                  : "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 border-rose-200 dark:border-rose-800 cursor-pointer"
                              }`}
                              data-tooltip={n === 0 ? "Nothing to clear" : "Clear Evidence"}
                            >
                              <TrashCanIcon className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-gray-50/60 dark:bg-gray-800/30">
                          <td colSpan={5} className="px-4 py-4">
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pl-14">
                              {FIELDS.map((f) => (
                                <div key={f.key} className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3">
                                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#AA2D7B] mb-1">{f.label}</p>
                                  {row[f.key] ? (
                                    <p className="text-xs text-gray-700 dark:text-gray-300 whitespace-pre-line leading-relaxed">{row[f.key]}</p>
                                  ) : (
                                    <p className="text-xs italic text-gray-400">Not set</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>

          <TablePagination
            currentPage={currentPage}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
            itemName="schedules"
          />
        </div>
      </AdminPageContainer>

      {/* EDIT MODAL */}
      {editing && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <form
            onSubmit={handleSave}
            className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-3xl w-full p-6 space-y-4 border border-gray-200 dark:border-gray-700 max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Evidence Matrix</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {editing.title} · ID {editing.schedule_id}
              </p>
              {isFetchingRow && (
                <p className="flex items-center gap-1.5 text-[11px] text-gray-400 mt-1.5">
                  <span className="w-3 h-3 border-2 border-[#AA2D7B] border-t-transparent rounded-full animate-spin" />
                  Loading saved evidence...
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {FIELDS.map((f, i) => {
                const value = form[f.key];
                const hasLegacyValue = Boolean(value && !f.options.includes(value));
                return (
                  <div key={f.key} className={i === FIELDS.length - 1 ? "md:col-span-2" : ""}>
                    <label
                      htmlFor={`evidence-field-${f.key}`}
                      className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1"
                    >
                      {f.label}
                    </label>
                    <select
                      id={`evidence-field-${f.key}`}
                      value={value}
                      onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      disabled={isFetchingRow || isSaving}
                      className="w-full text-sm px-3 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 outline-none focus:border-[#AA2D7B] focus:ring-1 focus:ring-[#AA2D7B] disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <option value="">-- Not set --</option>
                      {f.options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                      {hasLegacyValue && (
                        <option value={value}>{value} (current)</option>
                      )}
                    </select>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-gray-400">Select &ldquo;-- Not set --&rdquo; to clear a field.</p>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setEditing(null)}
                disabled={isSaving}
                className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || isFetchingRow}
                className="px-4 py-2 text-sm font-semibold bg-[#AA2D7B] hover:bg-[#8e2566] text-white rounded-lg transition-colors disabled:opacity-60"
              >
                {isSaving ? "Saving..." : "Save Evidence"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CLEAR CONFIRMATION MODAL */}
      {clearing && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">Clear Evidence Matrix</h3>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Clear all five evidence fields for{" "}
              <strong className="text-gray-900 dark:text-white">&ldquo;{clearing.title}&rdquo;</strong>? The schedule itself is not deleted.
            </p>
            <div className="flex items-center justify-end gap-3 pt-3">
              <button
                type="button"
                onClick={() => setClearing(null)}
                disabled={isClearing}
                className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearConfirm}
                disabled={isClearing}
                className="px-4 py-2 text-sm font-medium bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors disabled:opacity-60"
              >
                {isClearing ? "Clearing..." : "Clear"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
