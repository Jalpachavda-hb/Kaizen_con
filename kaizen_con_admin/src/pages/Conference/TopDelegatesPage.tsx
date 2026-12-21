import { useEffect, useMemo, useState } from "react";
import PageMeta from "../../components/common/PageMeta";
import { AdminPageContainer } from "../../components/common/AdminPageContainer";
import { TablePagination } from "../../components/common/TablePagination";
import { TableLoader } from "../../components/common/DataLoader";
import { getTopDelegates } from "../../api/ApiPath";

interface TopDelegate {
  rank: number;
  delegate_id: number;
  registration_id: string;
  first_name: string;
  last_name: string;
  email: string;
  stars: number;
  sessions_attended: number;
  last_attended_at: string | null;
}

/** API allows limit 1–500. */
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

const formatDateTime = (value: string | null | undefined) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const rankBadge = (rank: number) => {
  if (rank === 1) return "bg-amber-100 text-amber-800 border-amber-300";
  if (rank === 2) return "bg-gray-100 text-gray-700 border-gray-300";
  if (rank === 3) return "bg-orange-100 text-orange-800 border-orange-300";
  return "bg-[#faedf5] text-[#55355E] border-[#AA2D7B]/20";
};

export default function TopDelegatesPage() {
  const [delegates, setDelegates] = useState<TopDelegate[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  // GET /api/attendance/top-delegates?limit=&offset=
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getTopDelegates(pageSize, (currentPage - 1) * pageSize)
      .then((res) => {
        if (cancelled) return;
        setDelegates(Array.isArray(res?.results) ? res.results : []);
        setTotal(typeof res?.total_delegates === "number" ? res.total_delegates : 0);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load top delegates.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentPage, pageSize, reloadKey]);

  // Search filters the current page only (the API has no search parameter).
  const visibleDelegates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return delegates;
    return delegates.filter((d) =>
      [`${d.first_name} ${d.last_name}`, d.email, d.registration_id].some((v) => (v || "").toLowerCase().includes(q))
    );
  }, [delegates, search]);

  return (
    <>
      <PageMeta title="Top Delegates | Kaizen Con 2027" description="Delegates ranked by number of sessions attended" />

      <AdminPageContainer
        title="Top Delegates"
        subtitle="Delegates ranked by the number of sessions they have attended."
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search this page by name, email or registration ID..."
        actionButton={
          <button
            onClick={() => setReloadKey((k) => k + 1)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#AA2D7B] hover:bg-[#D85A9A] rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60"
          >
            <svg className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
            Refresh
          </button>
        }
      >
        {error && !loading ? (
          <div className="text-center py-12 text-sm">
            <p className="text-rose-600 font-semibold mb-3">{error}</p>
            <button
              onClick={() => setReloadKey((k) => k + 1)}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-100 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 text-gray-500 font-semibold uppercase tracking-wider text-[11px] bg-gray-50/50 dark:bg-gray-800/40">
                  <th className="py-3 px-4 w-20 text-center">Rank</th>
                  <th className="py-3 px-4">Delegate</th>
                  <th className="py-3 px-4">Registration ID</th>
                  <th className="py-3 px-4 text-center">Sessions Attended</th>
                  <th className="py-3 px-4 text-center">Stars</th>
                  <th className="py-3 px-4">Last Attended</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {loading ? (
                  <TableLoader colSpan={5} text="Loading top delegates..." />
                ) : visibleDelegates.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-gray-500 text-sm">
                      {delegates.length === 0 ? "No attendance has been recorded yet." : "No delegates on this page match your search."}
                    </td>
                  </tr>
                ) : (
                  visibleDelegates.map((d) => {
                    const fullName = `${d.first_name || ""} ${d.last_name || ""}`.trim() || "—";
                    return (
                      <tr key={d.delegate_id} className="hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors">
                        <td className="py-3 px-4 text-center">
                          <span className={`inline-flex items-center justify-center min-w-8 h-8 px-2 rounded-full border text-xs font-bold ${rankBadge(d.rank)}`}>
                            #{d.rank}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#55355E] to-[#AA2D7B] text-white flex items-center justify-center text-xs font-bold shrink-0">
                              {(d.first_name || "?").charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-gray-900 dark:text-gray-100 capitalize">{fullName}</div>
                              <div className="text-[11px] text-gray-500 truncate">{d.email || "—"}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-gray-500 max-w-[220px] truncate" title={d.registration_id}>
                          {d.registration_id || "—"}
                        </td>
                          <td className="py-3 px-4 text-center">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                            {d.sessions_attended}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                            {d.stars}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-gray-600 dark:text-gray-300 whitespace-nowrap">
                          {formatDateTime(d.last_attended_at)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {total > 0 && (
              <TablePagination
                currentPage={currentPage}
                totalItems={total}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                onPageChange={setCurrentPage}
                onPageSizeChange={(newSize) => {
                  setPageSize(newSize);
                  setCurrentPage(1);
                }}
                itemName="delegates"
              />
            )}
          </div>
        )}
      </AdminPageContainer>
    </>
  );
}
