import { useEffect, useMemo, useState, type ReactNode } from "react";
import PageMeta from "../../components/common/PageMeta";
import { AdminPageContainer } from "../../components/common/AdminPageContainer";
import { useToast } from "../../context/ToastContext";
import {
  getDelegateBans,
  type ModerationRecord,
} from "../../services/moderationService";
import { useHasModerationAdminKey } from "../../services/moderationAdminKey";
import {
  AdminKeyGate,
  EmptyState,
  ErrorBanner,
  FilterPills,
  ModerationPager,
  RefreshButton,
  TableSkeleton,
} from "../Moderation/ModerationUI";
import { formatDateTime } from "../Moderation/moderationFields";
import { DelegateActionModal } from "./DelegateActionModal";
import type { DelegateActionMode } from "./DelegateActionModal";

type BanFilter = "all" | "banned" | "active";

interface ActionTarget {
  id: number;
  name: string;
  mode: DelegateActionMode;
}

const FILTERS: { value: BanFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "banned", label: "Banned" },
  { value: "active", label: "Active" },
];

function asRecord(value: unknown): ModerationRecord | null {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as ModerationRecord;
  return null;
}

function flattenRecord(rec: ModerationRecord): ModerationRecord {
  const nested = asRecord(rec.delegate) || asRecord(rec.user) || asRecord(rec.profile);
  return nested ? { ...nested, ...rec } : rec;
}

function pick(rec: ModerationRecord, keys: string[]): unknown {
  for (const key of keys) {
    const value = rec[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

function asText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function delegateIdOf(rec: ModerationRecord): number | null {
  const raw = pick(rec, ["delegate_id", "delegateId", "id", "user_id"]);
  const n = typeof raw === "number" ? raw : Number(asText(raw));
  return Number.isInteger(n) && n > 0 ? n : null;
}

function bannedOf(rec: ModerationRecord, filter: BanFilter): boolean | null {
  const raw = pick(rec, ["is_banned", "banned", "isBanned"]);
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw === 1 ? true : raw === 0 ? false : null;
  const text = asText(raw).toLowerCase();
  if (text === "true" || text === "1" || text === "banned") return true;
  if (text === "false" || text === "0" || text === "active" || text === "unbanned") return false;
  const status = asText(pick(rec, ["ban_status", "status", "account_status"])).toLowerCase();
  if (!status) return filter === "all" ? null : filter === "banned";
  if (status === "active" || status.includes("unban")) return false;
  if (status.includes("ban")) return true;
  return filter === "all" ? null : filter === "banned";
}

function displayName(rec: ModerationRecord, id: number | null): string {
  const salutation = asText(pick(rec, ["salutation"]));
  const first = asText(pick(rec, ["first_name", "firstName"]));
  const last = asText(pick(rec, ["last_name", "lastName"]));
  const joined = `${salutation ? `${salutation} ` : ""}${first} ${last}`.trim();
  if (joined) return joined;
  const named = asText(pick(rec, ["name", "full_name", "fullName", "delegate_name", "display_name"]));
  if (named) return named;
  const value = asText(rec.value);
  if (value) return value;
  return id ? `Delegate #${id}` : "Delegate";
}

function locationOf(rec: ModerationRecord): { city: string; region: string } {
  const city = asText(pick(rec, ["city", "location"]));
  const state = asText(pick(rec, ["state"]));
  const country = asText(pick(rec, ["country"]));
  const region = [state, country].filter(Boolean).join(", ");
  return { city, region };
}

function initialsOf(name: string): string {
  const letters = name
    .split(" ")
    .filter((part) => part && !part.endsWith("."))
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();
  return letters || "D";
}

function InfoTile({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-800/40 px-3.5 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">{label}</div>
      <div className="mt-1 text-[13px] font-semibold text-gray-900 dark:text-white break-words">{value}</div>
    </div>
  );
}

function DelegateBanViewModal({
  record,
  filter,
  onClose,
}: {
  record: ModerationRecord;
  filter: BanFilter;
  onClose: () => void;
}) {
  const id = delegateIdOf(record);
  const name = displayName(record, id);
  const banned = bannedOf(record, filter);
  const email = asText(pick(record, ["email"])) || "—";
  const city = asText(pick(record, ["city"])) || "—";
  const region = locationOf(record).region;
  const bannedAt = asText(pick(record, ["banned_at", "bannedAt"]));
  const reason = asText(pick(record, ["ban_reason", "banReason", "reason"]));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delegate-ban-view-title"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-gray-200 dark:border-gray-800 bg-[#faedf5]/40 dark:bg-gray-800/40">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#55355E] to-[#AA2D7B] text-white flex items-center justify-center font-bold text-sm uppercase shadow-xs shrink-0">
              {initialsOf(name)}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="delegate-ban-view-title" className="text-base font-bold text-gray-900 dark:text-white truncate">
                  {name}
                </h3>
                <StatusBadge banned={banned} />
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Delegate ID <span className="font-mono font-bold text-[#AA2D7B]">#{id ?? "—"}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <InfoTile label="Email" value={email} />
            <InfoTile label="City" value={region ? `${city}, ${region}` : city} />
            <InfoTile label="Banned at" value={bannedAt ? formatDateTime(bannedAt) : "—"} />
            <InfoTile label="Status" value={banned === null ? "—" : banned ? "Banned" : "Active"} />
          </div>
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3.5 py-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">Ban reason</div>
            <p className={`mt-1 text-[13px] leading-relaxed ${reason ? "text-gray-900 dark:text-white font-medium" : "text-gray-400"}`}>
              {reason || "No ban reason recorded."}
            </p>
          </div>
        </div>

        <div className="flex justify-end px-5 py-3.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/30">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#AA2D7B] hover:bg-[#D85A9A] rounded-lg transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ banned }: { banned: boolean | null }) {
  if (banned === null) return <span className="text-gray-400">—</span>;
  if (banned) {
    return (
      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
        Banned
      </span>
    );
  }
  return (
    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
      Active
    </span>
  );
}

export default function DelegateBansPage() {
  const { success: toastSuccess } = useToast();
  const hasKey = useHasModerationAdminKey();
  const [filter, setFilter] = useState<BanFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<ModerationRecord[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [action, setAction] = useState<ActionTarget | null>(null);
  const [viewing, setViewing] = useState<ModerationRecord | null>(null);

  useEffect(() => {
    if (!hasKey) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    getDelegateBans({
      isBanned: filter === "all" ? undefined : filter === "banned",
      offset: (page - 1) * pageSize,
      limit: pageSize,
    })
      .then((res) => {
        if (cancelled) return;
        setRows(res.results.map(flattenRecord));
        setTotal(res.count);
      })
      .catch((err) => {
        if (cancelled) return;
        setRows([]);
        setTotal(null);
        setError(err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hasKey, filter, page, pageSize, refreshKey]);

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((rec) => {
      const id = delegateIdOf(rec);
      const loc = locationOf(rec);
      const haystack = [
        displayName(rec, id),
        asText(pick(rec, ["email"])),
        asText(pick(rec, ["phone", "mobile"])),
        asText(pick(rec, ["mci_no", "mci", "registration_no"])),
        asText(pick(rec, ["registration_id", "reg_id"])),
        loc.city,
        loc.region,
        asText(pick(rec, ["reason", "ban_reason", "banReason"])),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, search]);

  return (
    <>
      <PageMeta title="Ban / Unban | Kaizen Con 2027" description="List delegates and ban or unban them" />
      <AdminPageContainer
        title="Ban / Unban"
        subtitle="Lists delegates from the admin bans API. Ban and unban send the X-Admin-Key from the environment."
        searchPlaceholder="Filter name, email, MCI, city…"
        searchValue={search}
        onSearchChange={setSearch}
        actionButton={
          <div className="flex items-center gap-2">
            <FilterPills
              label="Status"
              value={filter}
              options={FILTERS}
              disabled={loading}
              onChange={(next) => {
                setFilter(next);
                setPage(1);
              }}
            />
            <RefreshButton onClick={() => setRefreshKey((k) => k + 1)} loading={loading} />
          </div>
        }
      >
        <AdminKeyGate description="Delegate ban, unban, and the bans list require the X-Admin-Key header. Set VITE_MODERATION_ADMIN_KEY in .env, or enter the key here for this tab.">
          {error ? <ErrorBanner error={error} onRetry={() => setRefreshKey((k) => k + 1)} /> : null}

          {loading && <TableSkeleton columns={6} />}

          {!loading && !error && visibleRows.length === 0 && (
            <EmptyState
              title={search.trim() ? "No delegates match this filter" : "No delegates in this list"}
              hint={
                search.trim()
                  ? "Search only checks the rows loaded on this page."
                  : filter === "banned"
                  ? "No banned delegates were returned."
                  : filter === "active"
                  ? "No active delegates were returned."
                  : "The bans list came back empty."
              }
            />
          )}

          {!loading && !error && visibleRows.length > 0 && (
            <div className="overflow-x-auto border border-gray-200 dark:border-gray-800 rounded-xl shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 font-bold uppercase tracking-wider text-[11px] bg-gray-50/80 dark:bg-gray-800/60">
                    <th className="py-3 px-4">Full name</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">City</th>
                    <th className="py-3 px-4">Banned at</th>
                    <th className="py-3 px-4">Ban reason</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800 bg-white dark:bg-gray-900">
                  {visibleRows.map((rec, index) => {
                    const id = delegateIdOf(rec);
                    const name = displayName(rec, id);
                    const banned = bannedOf(rec, filter);
                    const email = asText(pick(rec, ["email"]));
                    const city = asText(pick(rec, ["city"]));
                    const bannedAt = asText(pick(rec, ["banned_at", "bannedAt"]));
                    const reason = asText(pick(rec, ["ban_reason", "banReason", "reason"]));

                    return (
                      <tr key={`${id ?? "row"}-${index}`} className="hover:bg-[#faedf5]/25 dark:hover:bg-gray-800/40 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-gray-900 dark:text-gray-100 text-[13px]">{name}</div>
                          <div className="text-[10px] text-gray-400 font-mono mt-0.5">{id ? `ID #${id}` : ""}</div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-[11px] text-gray-700 dark:text-gray-300">
                          {email || "—"}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-[11px] text-gray-800 dark:text-gray-200">
                          {city || "—"}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-gray-600 dark:text-gray-400 text-[11px]">
                          {bannedAt ? formatDateTime(bannedAt) : "—"}
                        </td>
                        <td className="py-3.5 px-4 text-[11px] text-gray-700 dark:text-gray-300 max-w-[240px]">
                          <span className="line-clamp-2" title={reason || undefined}>{reason || "—"}</span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusBadge banned={banned} />
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewing(rec)}
                              className="p-1.5 text-xs font-semibold text-[#AA2D7B] dark:text-[#D85A9A] bg-[#faedf5]/70 hover:bg-[#faedf5] dark:bg-pink-950/40 dark:hover:bg-pink-900/50 rounded-lg border border-[#AA2D7B]/20 dark:border-[#AA2D7B]/40 transition-colors cursor-pointer inline-flex items-center justify-center"
                              data-tooltip="View details"
                              aria-label={`View ${name}`}
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                              </svg>
                            </button>
                            {banned !== true && (
                              <button
                                type="button"
                                disabled={!id || action !== null}
                                onClick={() => id && setAction({ id, name, mode: "ban" })}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                Ban
                              </button>
                            )}
                            {banned !== false && (
                              <button
                                type="button"
                                disabled={!id || action !== null}
                                onClick={() => id && setAction({ id, name, mode: "unban" })}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                Unban
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <ModerationPager
                page={page}
                pageSize={pageSize}
                total={total}
                pageItemCount={rows.length}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                itemName="delegates"
              />
            </div>
          )}
        </AdminKeyGate>
      </AdminPageContainer>

      {viewing && (
        <DelegateBanViewModal record={viewing} filter={filter} onClose={() => setViewing(null)} />
      )}

      {action && (
        <DelegateActionModal
          mode={action.mode}
          delegateId={action.id}
          delegateName={action.name}
          onClose={() => setAction(null)}
          onDone={(res) => {
            const verb = action.mode === "ban" ? "banned" : "unbanned";
            const fallback = `${action.name} is now ${verb}.`;
            toastSuccess(res.message && !/^(ok|success|string)$/i.test(res.message) ? res.message : fallback);
            setAction(null);
            setRefreshKey((k) => k + 1);
          }}
        />
      )}

    </>
  );
}
