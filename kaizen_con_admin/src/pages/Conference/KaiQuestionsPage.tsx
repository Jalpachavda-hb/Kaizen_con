import React, { useState, useEffect, useCallback, useMemo, useRef, useLayoutEffect } from "react";
import PageMeta from "../../components/common/PageMeta";
import { AdminPageContainer } from "../../components/common/AdminPageContainer";
import { TablePagination } from "../../components/common/TablePagination";
import { useToast } from "../../context/ToastContext";
import {
  getKnowledgeQuestions,
  saveKnowledgeQuestion,
  deleteKnowledgeQuestion,
} from "../../api/ApiPath";
import { TrashCanIcon } from "../../icons/conferenceIcons";

type Category = "kai" | "general";

interface KnowledgeQuestion {
  id: number;
  question: string;
  normalized_question?: string;
  answer: string;
  category?: string;
  source?: string;
  is_fallback?: boolean;
  is_cached?: boolean;
  is_manual?: boolean;
  hit_count?: number;
  last_accessed_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

interface FormState {
  id?: number;
  question: string;
  answer: string;
  category: Category;
  is_cached: boolean;
}

const EMPTY_FORM: FormState = { question: "", answer: "", category: "kai", is_cached: true };

/** The API allows at most 500 per request. Load pages until the list is complete. */
const PAGE_LIMIT = 500;
const MAX_PAGES = 20;

const formatDateTime = (value?: string | null) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString([], { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const Pill: React.FC<{ tone: "purple" | "gray" | "amber" | "emerald" | "sky"; children: React.ReactNode }> = ({
  tone,
  children,
}) => {
  const tones: Record<string, string> = {
    purple: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/50",
    gray: "bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700",
    amber: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50",
    sky: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/50",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap ${tones[tone]}`}>
      {children}
    </span>
  );
};

const CLAMP_LINES = 3;

/**
 * Answer text clamped to 3 lines. "Show more / less" appears only when the text
 * really takes more than 3 lines at the current width (re-checked on resize).
 */
const ClampedText: React.FC<{ text: string; isOpen: boolean; onToggle: () => void }> = ({ text, isOpen, onToggle }) => {
  const ref = useRef<HTMLParagraphElement>(null);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const style = window.getComputedStyle(el);
      let lineHeight = parseFloat(style.lineHeight);
      if (Number.isNaN(lineHeight)) lineHeight = parseFloat(style.fontSize) * 1.5;
      // scrollHeight is the full text height, whether clamped or expanded
      setOverflows(el.scrollHeight > lineHeight * CLAMP_LINES + 2);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);

  return (
    <>
      <p ref={ref} className={`whitespace-pre-line leading-relaxed ${isOpen ? "" : "line-clamp-3"}`}>
        {text}
      </p>
      {overflows && (
        <button type="button" onClick={onToggle} className="mt-1 text-[11px] font-semibold text-[#AA2D7B] hover:underline">
          {isOpen ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
};

export default function KaiQuestionsPage() {
  const { success, error: toastError } = useToast();

  const [questions, setQuestions] = useState<KnowledgeQuestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Server-side filters
  const [categoryFilter, setCategoryFilter] = useState<"all" | Category>("all");
  const [fallbackFilter, setFallbackFilter] = useState<"all" | "true" | "false">("all");
  // Client-side search
  const [search, setSearch] = useState("");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Create / edit modal
  const [form, setForm] = useState<FormState | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Delete modal
  const [deleting, setDeleting] = useState<KnowledgeQuestion | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Expanded answer rows
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const loadQuestions = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const params: { category?: string; is_fallback?: boolean } = {};
      if (categoryFilter !== "all") params.category = categoryFilter;
      if (fallbackFilter !== "all") params.is_fallback = fallbackFilter === "true";

      const all: KnowledgeQuestion[] = [];
      for (let page = 0; page < MAX_PAGES; page++) {
        const batch: KnowledgeQuestion[] = await getKnowledgeQuestions({
          ...params,
          limit: PAGE_LIMIT,
          offset: page * PAGE_LIMIT,
        });
        all.push(...batch);
        if (batch.length < PAGE_LIMIT) break;
      }
      setQuestions(all);
    } catch (err: any) {
      console.error("Failed to load knowledge questions:", err);
      setLoadError(err?.message || "Failed to load questions.");
      setQuestions([]);
    } finally {
      setIsLoading(false);
    }
  }, [categoryFilter, fallbackFilter]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter, fallbackFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return questions;
    return questions.filter(
      (item) =>
        (item.question || "").toLowerCase().includes(q) ||
        (item.answer || "").toLowerCase().includes(q) ||
        (item.source || "").toLowerCase().includes(q) ||
        String(item.id).includes(q)
    );
  }, [questions, search]);

  const paginated = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  // Go back a page if a delete empties the current one
  useEffect(() => {
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [filtered.length, pageSize, currentPage]);

  const stats = useMemo(
    () => ({
      total: questions.length,
      kai: questions.filter((q) => q.category === "kai").length,
      fallback: questions.filter((q) => q.is_fallback).length,
      hits: questions.reduce((sum, q) => sum + (q.hit_count || 0), 0),
    }),
    [questions]
  );

  const openCreate = () => setForm({ ...EMPTY_FORM });

  const openEdit = (item: KnowledgeQuestion) =>
    setForm({
      id: item.id,
      question: item.question || "",
      answer: item.answer || "",
      category: item.category === "general" ? "general" : "kai",
      is_cached: item.is_cached ?? true,
    });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || isSaving) return;
    if (!form.question.trim() || !form.answer.trim()) {
      toastError("Question and answer are both required.");
      return;
    }

    setIsSaving(true);
    try {
      const saved: KnowledgeQuestion | null = await saveKnowledgeQuestion({ ...form, id: form.id ?? null });
      const isEdit = form.id !== undefined;

      if (saved && typeof saved === "object" && saved.id !== undefined) {
        setQuestions((prev) => {
          const idx = prev.findIndex((q) => q.id === saved.id);
          if (idx === -1) return [saved, ...prev];
          const next = prev.slice();
          next[idx] = { ...prev[idx], ...saved };
          return next;
        });
      } else {
        await loadQuestions();
      }

      success(isEdit ? "Answer updated successfully." : "Question added successfully.");
      setForm(null);
    } catch (err: any) {
      console.error("Save knowledge question failed:", err);
      toastError(err?.message || "Failed to save question.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleting || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteKnowledgeQuestion(deleting.id);
      setQuestions((prev) => prev.filter((q) => q.id !== deleting.id));
      success("Question deleted.");
      setDeleting(null);
    } catch (err: any) {
      console.error("Delete knowledge question failed:", err);
      toastError(err?.message || "Failed to delete question.");
    } finally {
      setIsDeleting(false);
    }
  };

  const toggleExpanded = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const inputCls =
    "w-full text-sm px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 outline-none focus:border-[#AA2D7B] focus:ring-1 focus:ring-[#AA2D7B]";

  return (
    <>
      <PageMeta
        title="KAi Questions | KaizenCon Admin"
        description="Review and edit the questions and answers KAi has learned or cached."
      />

      <AdminPageContainer
        title="KAi Questions"
        subtitle="Questions asked to KAi and their answers. Edit an answer, add a manual Q&A, or remove an entry."
        actionButton={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadQuestions}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/60 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <svg className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2" />
              </svg>
              Refresh
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#AA2D7B] text-white hover:bg-[#8e2566] shadow-xs transition-colors cursor-pointer"
            >
              <span className="text-sm leading-none">+</span> Add Q&amp;A
            </button>
          </div>
        }
      >
        {/* Metric cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mb-6">
          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-gray-200 dark:border-gray-700 shadow-2xs">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Total Questions</span>
            <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{stats.total}</p>
            <span className="text-[11px] text-gray-400">Matching current filters</span>
          </div>
          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-purple-200 dark:border-purple-900/50 shadow-2xs">
            <span className="text-xs font-medium text-purple-600 dark:text-purple-400">KAi Category</span>
            <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-1">{stats.kai}</p>
            <span className="text-[11px] text-gray-400">Conference-specific answers</span>
          </div>
          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-amber-200 dark:border-amber-900/50 shadow-2xs">
            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Fallback Answers</span>
            <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{stats.fallback}</p>
            <span className="text-[11px] text-gray-400">KAi could not answer — review these</span>
          </div>
          <div className="bg-white dark:bg-gray-800 p-4 rounded-xl border border-pink-200 dark:border-pink-900/50 shadow-2xs">
            <span className="text-xs font-medium text-pink-600 dark:text-pink-400">Total Hits</span>
            <p className="text-2xl font-bold text-pink-600 dark:text-pink-400 mt-1">{stats.hits}</p>
            <span className="text-[11px] text-gray-400">Times answers were served</span>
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
              placeholder="Search question, answer, source or ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-800 dark:text-gray-200 outline-none focus:border-[#AA2D7B]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as any)}
              className="text-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-2.5 py-1.5 text-gray-700 dark:text-gray-300 outline-none"
            >
              <option value="all">All Categories</option>
              <option value="kai">KAi</option>
              <option value="general">General</option>
            </select>
            <div className="inline-flex p-0.5 bg-gray-200 dark:bg-gray-800 rounded-lg text-xs font-medium">
              {[
                { id: "all", label: "All" },
                { id: "true", label: "Fallback" },
                { id: "false", label: "Answered" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFallbackFilter(opt.id as any)}
                  className={`px-2.5 py-1 rounded-md transition-all ${
                    fallbackFilter === opt.id
                      ? "bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-2xs font-semibold"
                      : "text-gray-600 dark:text-gray-400 hover:text-gray-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-2xs">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800 text-left text-xs">
            <thead className="bg-gray-50/80 dark:bg-gray-800/50 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 min-w-[260px]">Question</th>
                <th className="px-4 py-3 min-w-[320px]">Answer</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Flags</th>
                <th className="px-4 py-3 text-center">Hits</th>
                <th className="px-4 py-3 whitespace-nowrap">Updated</th>
                <th className="px-4 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-5 h-5 border-2 border-[#AA2D7B] border-t-transparent rounded-full animate-spin" />
                      <span>Loading KAi questions...</span>
                    </div>
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <p className="text-red-600 dark:text-red-400 font-semibold">{loadError}</p>
                    <button type="button" onClick={loadQuestions} className="mt-2 text-xs font-bold underline text-gray-600 dark:text-gray-300">
                      Try again
                    </button>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-500 dark:text-gray-400">
                    <p className="font-semibold text-gray-700 dark:text-gray-300">No questions found.</p>
                    <p className="text-xs text-gray-400 mt-1">Try changing the filters, or add a Q&amp;A manually.</p>
                  </td>
                </tr>
              ) : (
                paginated.map((item) => {
                  const isOpen = expanded.has(item.id);
                  return (
                    <tr key={item.id} className="hover:bg-gray-50/60 dark:hover:bg-gray-800/40 transition-colors">
                      <td className="px-4 py-3 align-top">
                        <p className="text-sm font-semibold text-gray-900 dark:text-white leading-snug">{item.question}</p>
                        <span className="text-[10px] text-gray-400 font-mono mt-1 block">
                          ID: {item.id}
                          {item.source ? ` · ${item.source}` : ""}
                        </span>
                      </td>
                      <td className="px-4 py-3 align-top text-gray-700 dark:text-gray-300">
                        {item.answer ? (
                          <ClampedText text={item.answer} isOpen={isOpen} onToggle={() => toggleExpanded(item.id)} />
                        ) : (
                          <span className="italic text-gray-400">No answer</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <Pill tone={item.category === "kai" ? "purple" : "gray"}>{item.category === "kai" ? "KAi" : item.category || "general"}</Pill>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap gap-1">
                          {item.is_fallback && <Pill tone="amber">Fallback</Pill>}
                          {item.is_cached && <Pill tone="emerald">Cached</Pill>}
                          {item.is_manual && <Pill tone="sky">Manual</Pill>}
                          {!item.is_fallback && !item.is_cached && !item.is_manual && <span className="text-gray-400">—</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top text-center font-semibold text-gray-700 dark:text-gray-300">{item.hit_count ?? 0}</td>
                      <td className="px-4 py-3 align-top text-gray-400 whitespace-nowrap">
                        {formatDateTime(item.updated_at || item.created_at)}
                      </td>
                      <td className="px-4 py-3 align-top text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="p-1.5 text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 rounded-lg border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer"
                            data-tooltip="Edit Answer"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                              <path d="M12 20h9" />
                              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                            </svg>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(item)}
                            className="p-1.5 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 rounded-lg border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer"
                            data-tooltip="Delete Question"
                          >
                            <TrashCanIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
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
            itemName="questions"
          />
        </div>
      </AdminPageContainer>

      {/* CREATE / EDIT MODAL */}
      {form && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <form
            onSubmit={handleSave}
            className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-2xl w-full p-6 space-y-4 border border-gray-200 dark:border-gray-700 max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {form.id !== undefined ? "Edit Answer" : "Add Q&A"}
              </h3>
              {form.id !== undefined && <p className="text-xs text-gray-400 mt-0.5">Question ID: {form.id}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Question <span className="text-red-500">*</span>
              </label>
              <textarea
                value={form.question}
                onChange={(e) => setForm({ ...form, question: e.target.value })}
                rows={2}
                className={inputCls}
                placeholder="e.g. Where is the registration desk?"
                autoFocus={form.id === undefined}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Answer <span className="text-red-500">*</span>
              </label>
              <textarea
                value={form.answer}
                onChange={(e) => setForm({ ...form, answer: e.target.value })}
                rows={8}
                className={inputCls}
                placeholder="The answer KAi should give"
                autoFocus={form.id !== undefined}
              />
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as Category })}
                  className="text-sm px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-200 outline-none focus:border-[#AA2D7B]"
                >
                  <option value="kai">KAi</option>
                  <option value="general">General</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 mt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_cached}
                  onChange={(e) => setForm({ ...form, is_cached: e.target.checked })}
                  className="w-4 h-4 accent-[#AA2D7B]"
                />
                Cache this answer (serve it directly when asked)
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setForm(null)}
                disabled={isSaving}
                className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 text-sm font-semibold bg-[#AA2D7B] hover:bg-[#8e2566] text-white rounded-lg transition-colors disabled:opacity-60"
              >
                {isSaving ? "Saving..." : form.id !== undefined ? "Update Answer" : "Add Q&A"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleting && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white">Delete Question</h3>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Delete <strong className="text-gray-900 dark:text-white">&ldquo;{deleting.question}&rdquo;</strong>? KAi will no
              longer use this answer. This cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3 pt-3">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                disabled={isDeleting}
                className="px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
                className="px-4 py-2 text-sm font-medium bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors disabled:opacity-60"
              >
                {isDeleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
