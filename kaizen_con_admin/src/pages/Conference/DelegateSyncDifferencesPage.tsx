import { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import PageMeta from "../../components/common/PageMeta";
import { AdminPageContainer } from "../../components/common/AdminPageContainer";
import { TablePagination } from "../../components/common/TablePagination";
import { TableLoader } from "../../components/common/DataLoader";
import { getDelegateSyncDifferences, syncDelegates } from "../../api/ApiPath";
import { getModerationAdminKey, setModerationAdminKey } from "../../services/moderationAdminKey";
import { useToast } from "../../context/ToastContext";
import { ModalShell, btnPrimary } from "../Moderation/ModerationUI";

/**
 * GET /api/delegates/sync/differences
 * {
 *   summary: { live_records, database_records, matched, live_only, database_only, records_with_differences },
 *   records: [{ sr_no, status: "matched" | "different" | "live_only", changed_fields: { field: { live, database } },
 *               live: {...source row}, database: {...saved delegate} | null }],
 *   database_only: [{...saved delegate}]
 * }
 */
type Json = Record<string, unknown>;
type RecordStatus = "matched" | "different" | "live_only" | string;

interface ChangedField {
  live: unknown;
  database: unknown;
}

interface SyncRecord {
  sr_no: number | null;
  status: RecordStatus;
  changed_fields: Record<string, ChangedField> | null;
  live: Json | null;
  database: Json | null;
}

interface SyncSummary {
  live_records?: number;
  database_records?: number;
  matched?: number;
  live_only?: number;
  database_only?: number;
  records_with_differences?: number;
}

interface SyncDifferences {
  summary: SyncSummary;
  records: SyncRecord[];
  database_only: Json[];
}

type TabKey = "different" | "live_only" | "database_only" | "matched" | "all";

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  matched: { label: "Matched", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  different: { label: "Different", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  live_only: { label: "Live Only", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  database_only: { label: "Database Only", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};

const humanize = (key: string) =>
  key
    .replace(/[._]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

const isEmpty = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

const display = (v: unknown): string => {
  if (isEmpty(v)) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v).trim();
};

const formatDate = (v: unknown) => {
  if (isEmpty(v)) return "—";
  const d = new Date(String(v).replace(" ", "T"));
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const pick = (obj: Json | null | undefined, keys: string[]): string => {
  if (!obj) return "";
  for (const k of keys) {
    const v = obj[k];
    if (!isEmpty(v)) return String(v).trim();
  }
  return "";
};

/** Name, registration ID, category and contact from the live row, falling back to the saved delegate. */
const recordInfo = (r: SyncRecord) => {
  const name = (row: Json | null, first: string[], last: string[], sal: string[]) =>
    [pick(row, sal), pick(row, first), pick(row, last)].filter(Boolean).join(" ");
  return {
    name:
      name(r.live, ["FirstName"], ["LastName"], ["Salutation"]) ||
      name(r.database, ["first_name"], ["last_name"], ["salutation"]) ||
      "—",
    regId: pick(r.live, ["Reg. ID"]) || pick(r.database, ["registration_id"]) || "—",
    category: pick(r.live, ["Reg. Catg."]) || pick(r.database, ["reg_category"]) || "—",
    city: pick(r.live, ["City"]) || pick(r.database, ["city"]),
    dbId: r.database?.id as number | undefined,
  };
};

const normalize = (raw: unknown): SyncDifferences => {
  const d = (raw && typeof raw === "object" ? raw : {}) as Json;
  return {
    summary: (d.summary && typeof d.summary === "object" ? d.summary : {}) as SyncSummary,
    records: Array.isArray(d.records) ? (d.records as SyncRecord[]) : [],
    database_only: Array.isArray(d.database_only) ? (d.database_only as Json[]) : [],
  };
};

const isAuthError = (err: any) => err?.status === 401 || err?.status === 403;

/** Ask for the X-Admin-Key, keep it in memory for this tab, return it (or null when cancelled). */
const promptAdminKey = async (): Promise<string | null> => {
  const { value } = await Swal.fire({
    title: "Admin key required",
    text: "This endpoint needs the X-Admin-Key. It is kept in memory for this tab only.",
    input: "password",
    inputPlaceholder: "X-Admin-Key",
    showCancelButton: true,
    confirmButtonText: "Continue",
    confirmButtonColor: "#AA2D7B",
  });
  if (!value || !String(value).trim()) return null;
  setModerationAdminKey(String(value));
  return String(value).trim();
};

const StatusBadge = ({ status }: { status: string }) => {
  const s = STATUS_STYLE[status] || { label: humanize(status), cls: "bg-gray-50 text-gray-600 border-gray-200" };
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${s.cls}`}>
      {s.label}
    </span>
  );
};

/** Key/value list of one side of a record. */
const RecordColumn = ({ title, row, tone }: { title: string; row: Json | null; tone: string }) => (
  <div className="rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden">
    <div className={`px-3 py-2 text-[11px] font-bold uppercase tracking-wider ${tone}`}>{title}</div>
    {row ? (
      <dl className="divide-y divide-gray-100 dark:divide-gray-800">
        {Object.entries(row).map(([k, v]) => (
          <div key={k} className="grid grid-cols-5 gap-2 px-3 py-1.5">
            <dt className="col-span-2 text-gray-500">{humanize(k)}</dt>
            <dd className="col-span-3 text-gray-800 dark:text-gray-200 break-words">{display(v)}</dd>
          </div>
        ))}
      </dl>
    ) : (
      <p className="px-3 py-6 text-center text-gray-400">Not present</p>
    )}
  </div>
);

export default function DelegateSyncDifferencesPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [data, setData] = useState<SyncDifferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey | null>(null);
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [viewRecord, setViewRecord] = useState<SyncRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let res;
      try {
        res = await getDelegateSyncDifferences(getModerationAdminKey());
      } catch (err: any) {
        if (!isAuthError(err)) throw err;
        const key = await promptAdminKey();
        if (!key) throw err;
        res = await getDelegateSyncDifferences(key);
      }
      setData(normalize(res));
    } catch (err: any) {
      setError(err?.message || "Failed to load sync differences.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runSync = async () => {
    setSyncing(true);
    try {
      let res;
      try {
        res = await syncDelegates(getModerationAdminKey());
      } catch (err: any) {
        if (!isAuthError(err)) throw err;
        const key = await promptAdminKey();
        if (!key) return;
        res = await syncDelegates(key);
      }
      const r = (res || {}) as Json;
      toastSuccess(
        `Sync done: ${r.inserted ?? 0} inserted, ${r.already_present ?? 0} already present, ${r.adopted ?? 0} adopted, ${r.skipped ?? 0} skipped`
      );
      await load();
    } catch (err: any) {
      toastError(err?.message || "Failed to sync delegates");
    } finally {
      setSyncing(false);
    }
  };

  const records = data?.records ?? [];
  const dbOnly = data?.database_only ?? [];
  const summary = data?.summary ?? {};

  const counts: Record<TabKey, number> = useMemo(
    () => ({
      different: records.filter((r) => r.status === "different").length,
      live_only: records.filter((r) => r.status === "live_only").length,
      matched: records.filter((r) => r.status === "matched").length,
      database_only: dbOnly.length,
      all: records.length,
    }),
    [records, dbOnly]
  );

  // Open on the first list that needs attention.
  const activeTab: TabKey =
    tab ?? (counts.different ? "different" : counts.live_only ? "live_only" : counts.database_only ? "database_only" : "all");

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, search, pageSize]);

  const q = search.trim().toLowerCase();

  const visibleRecords = useMemo(() => {
    const list = activeTab === "all" ? records : records.filter((r) => r.status === activeTab);
    if (!q) return list;
    return list.filter((r) => {
      const i = recordInfo(r);
      return [i.name, i.regId, i.category, i.city, String(r.sr_no ?? ""), ...Object.keys(r.changed_fields || {})].some(
        (v) => v.toLowerCase().includes(q)
      );
    });
  }, [records, activeTab, q]);

  const visibleDbOnly = useMemo(() => {
    if (!q) return dbOnly;
    return dbOnly.filter((d) =>
      ["registration_id", "first_name", "last_name", "email", "phone", "reg_category", "city"].some((k) =>
        display(d[k]).toLowerCase().includes(q)
      )
    );
  }, [dbOnly, q]);

  const isDbTab = activeTab === "database_only";
  const totalRows = isDbTab ? visibleDbOnly.length : visibleRecords.length;
  const start = (currentPage - 1) * pageSize;
  const busy = loading || syncing;

  const summaryCards: { key: string; label: string; hint: string; value?: number; tab?: TabKey; accent: string }[] = [
    { key: "live", label: "Live Records", hint: "Rows in the registration source", value: summary.live_records, tab: "all", accent: "text-[#55355E]" },
    { key: "db", label: "Database Records", hint: "Delegates saved in admin", value: summary.database_records, accent: "text-[#55355E]" },
    { key: "matched", label: "Matched", hint: "Identical in both", value: summary.matched, tab: "matched", accent: "text-emerald-600" },
    { key: "diff", label: "With Differences", hint: "Fields that do not match", value: summary.records_with_differences, tab: "different", accent: "text-amber-600" },
    { key: "live_only", label: "Live Only", hint: "Not yet in database — run Sync", value: summary.live_only, tab: "live_only", accent: "text-sky-600" },
    { key: "db_only", label: "Database Only", hint: "Not in the live source", value: summary.database_only, tab: "database_only", accent: "text-rose-600" },
  ];

  const tabs: { key: TabKey; label: string }[] = [
    { key: "different", label: "Different" },
    { key: "live_only", label: "Live Only" },
    { key: "database_only", label: "Database Only" },
    { key: "matched", label: "Matched" },
    { key: "all", label: "All Live Records" },
  ];

  const colCount = isDbTab ? 8 : 7;

  return (
    <>
      <PageMeta title="Sync Differences | Kaizen Con 2027" description="Compare live registrations with saved delegates" />

      <AdminPageContainer
        title="Sync Differences"
        subtitle="Compare live registrations with the delegates saved in the admin panel."
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search name, reg. ID, category, city..."
        actionButton={
          <div className="flex items-center gap-2">
            <button
              onClick={() => void load()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#55355E] bg-white border border-gray-200 hover:bg-gray-50 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <svg className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
              Refresh
            </button>
            <button
              onClick={() => void runSync()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#AA2D7B] hover:bg-[#D85A9A] rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <svg className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              {syncing ? "Syncing..." : "Sync Now"}
            </button>
          </div>
        }
      >
        {error && !loading ? (
          <div className="text-center py-12 text-sm">
            <p className="text-rose-600 font-semibold mb-3">{error}</p>
            <button
              onClick={() => void load()}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-100 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="p-5 space-y-5">
            {/* Summary */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
              {summaryCards.map((c) => {
                const clickable = Boolean(c.tab);
                const active = c.tab && c.tab === activeTab;
                return (
                  <button
                    key={c.key}
                    type="button"
                    disabled={!clickable}
                    onClick={() => c.tab && setTab(c.tab)}
                    className={`text-left p-3.5 rounded-xl border bg-white dark:bg-gray-800/50 transition-colors ${
                      active ? "border-[#AA2D7B] ring-1 ring-[#AA2D7B]/30" : "border-gray-200 dark:border-gray-800"
                    } ${clickable ? "cursor-pointer hover:border-[#AA2D7B]/50" : "cursor-default"}`}
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">{c.label}</div>
                    <div className={`text-2xl font-bold mt-1 ${c.accent} dark:text-white`}>
                      {loading ? "…" : c.value ?? 0}
                    </div>
                    <div className="text-[11px] text-gray-400 mt-0.5">{c.hint}</div>
                  </button>
                );
              })}
            </div>

            {/* Tabs */}
            <div className="flex flex-wrap gap-2">
              {tabs.map((t) => {
                const active = t.key === activeTab;
                return (
                  <button
                    key={t.key}
                    onClick={() => setTab(t.key)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? "bg-[#AA2D7B] text-white border-[#AA2D7B]"
                        : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50 dark:bg-gray-900 dark:text-gray-200 dark:border-gray-700"
                    }`}
                  >
                    {t.label} ({loading ? "…" : counts[t.key]})
                  </button>
                );
              })}
            </div>

            {/* Table */}
            <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 text-gray-500 font-semibold uppercase tracking-wider text-[11px] bg-gray-50/50 dark:bg-gray-800/40">
                    {isDbTab ? (
                      <>
                        <th className="py-3 px-4">DB ID</th>
                        <th className="py-3 px-4">Delegate</th>
                        <th className="py-3 px-4">Reg. ID</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Email</th>
                        <th className="py-3 px-4">Phone</th>
                        <th className="py-3 px-4">Location</th>
                        <th className="py-3 px-4">Reg. Date</th>
                      </>
                    ) : (
                      <>
                        <th className="py-3 px-4 w-20">Sr. No.</th>
                        <th className="py-3 px-4">Delegate</th>
                        <th className="py-3 px-4">Reg. ID</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Changed Fields</th>
                        <th className="py-3 px-4 text-center">Action</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {loading ? (
                    <TableLoader colSpan={colCount} text="Comparing registrations..." />
                  ) : totalRows === 0 ? (
                    <tr>
                      <td colSpan={colCount} className="py-12 text-center text-gray-500 text-sm">
                        {search ? "No rows match your search." : "Nothing in this list."}
                      </td>
                    </tr>
                  ) : isDbTab ? (
                    visibleDbOnly.slice(start, start + pageSize).map((d, i) => (
                      <tr key={String(d.id ?? i)} className="hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors">
                        <td className="py-3 px-4 text-gray-500">{display(d.id)}</td>
                        <td className="py-3 px-4 font-semibold text-gray-900 dark:text-white">
                          {[d.salutation, d.first_name, d.last_name].filter((v) => !isEmpty(v)).join(" ") || "—"}
                        </td>
                        <td className="py-3 px-4 font-mono text-gray-700 dark:text-gray-300">{display(d.registration_id)}</td>
                        <td className="py-3 px-4 text-gray-700 dark:text-gray-300">{display(d.reg_category)}</td>
                        <td className="py-3 px-4 text-gray-700 dark:text-gray-300">{display(d.email)}</td>
                        <td className="py-3 px-4 text-gray-700 dark:text-gray-300">{display(d.phone)}</td>
                        <td className="py-3 px-4 text-gray-700 dark:text-gray-300">
                          {[d.city, d.state].filter((v) => !isEmpty(v)).join(", ") || "—"}
                        </td>
                        <td className="py-3 px-4 text-gray-500 whitespace-nowrap">{formatDate(d.registration_date)}</td>
                      </tr>
                    ))
                  ) : (
                    visibleRecords.slice(start, start + pageSize).map((r, i) => {
                      const info = recordInfo(r);
                      const changed = Object.keys(r.changed_fields || {});
                      return (
                        <tr key={`${r.sr_no ?? "x"}-${i}`} className="hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors">
                          <td className="py-3 px-4 text-gray-500">{display(r.sr_no)}</td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-gray-900 dark:text-white">{info.name}</div>
                            {info.city && <div className="text-[11px] text-gray-400">{info.city}</div>}
                          </td>
                          <td className="py-3 px-4 font-mono text-gray-700 dark:text-gray-300">{info.regId}</td>
                          <td className="py-3 px-4 text-gray-700 dark:text-gray-300">{info.category}</td>
                          <td className="py-3 px-4">
                            <StatusBadge status={r.status} />
                          </td>
                          <td className="py-3 px-4">
                            {changed.length === 0 ? (
                              <span className="text-gray-400">—</span>
                            ) : (
                              <div className="flex flex-wrap gap-1 max-w-sm">
                                {changed.slice(0, 4).map((f) => (
                                  <span key={f} className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
                                    {humanize(f)}
                                  </span>
                                ))}
                                {changed.length > 4 && (
                                  <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-semibold">
                                    +{changed.length - 4} more
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={() => setViewRecord(r)}
                              title="Compare live and database"
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#AA2D7B]/20 bg-[#faedf5] text-[#AA2D7B] hover:bg-[#AA2D7B] hover:text-white transition-colors cursor-pointer"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                                <circle cx="12" cy="12" r="3" />
                              </svg>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {!loading && totalRows > 0 && (
              <TablePagination
                currentPage={currentPage}
                totalItems={totalRows}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
                itemName="records"
              />
            )}
          </div>
        )}
      </AdminPageContainer>

      {/* Compare modal */}
      {viewRecord && (
        <ModalShell
          title={
            <span className="flex items-center gap-2">
              {recordInfo(viewRecord).name}
              <StatusBadge status={viewRecord.status} />
            </span>
          }
          subtitle={`Sr. No. ${display(viewRecord.sr_no)} · Reg. ID ${recordInfo(viewRecord).regId}${
            recordInfo(viewRecord).dbId !== undefined ? ` · DB ID ${recordInfo(viewRecord).dbId}` : ""
          }`}
          maxWidth="max-w-4xl"
          onClose={() => setViewRecord(null)}
          footer={
            <button type="button" className={btnPrimary} onClick={() => setViewRecord(null)}>
              Close
            </button>
          }
        >
          {Object.keys(viewRecord.changed_fields || {}).length > 0 && (
            <div className="mb-5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2">Changed Fields</h4>
              <div className="overflow-x-auto rounded-xl border border-amber-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-amber-50 text-amber-800 text-[11px] uppercase tracking-wider">
                      <th className="py-2 px-3">Field</th>
                      <th className="py-2 px-3">Live</th>
                      <th className="py-2 px-3">Database</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100">
                    {Object.entries(viewRecord.changed_fields || {}).map(([field, v]) => (
                      <tr key={field}>
                        <td className="py-2 px-3 font-semibold text-gray-700 dark:text-gray-200">{humanize(field)}</td>
                        <td className="py-2 px-3 text-sky-700 break-words">{display(v?.live)}</td>
                        <td className="py-2 px-3 text-[#55355E] dark:text-gray-200 break-words">{display(v?.database)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {viewRecord.status === "live_only" && (
            <p className="mb-4 px-3 py-2 rounded-lg bg-sky-50 text-sky-700 border border-sky-200">
              This registration is not in the database yet. Run <b>Sync Now</b> to add it.
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <RecordColumn title="Live (registration source)" row={viewRecord.live} tone="bg-sky-50 text-sky-700" />
            <RecordColumn title="Database (saved delegate)" row={viewRecord.database} tone="bg-[#faedf5] text-[#55355E]" />
          </div>
        </ModalShell>
      )}
    </>
  );
}
