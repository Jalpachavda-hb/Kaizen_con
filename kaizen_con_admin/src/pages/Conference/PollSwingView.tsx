import { useCallback, useEffect, useState } from "react";
import { getPollSwing } from "../../api/ApiPath";

interface SwingSide {
  poll_id: number;
  is_active: boolean;
  total_votes: number;
}

interface SwingOption {
  text: string;
  before_votes: number;
  after_votes: number;
  before_percent: number;
  after_percent: number;
  swing: number;
}

interface PollSwing {
  question: string;
  before: SwingSide | null;
  after: SwingSide | null;
  options: SwingOption[];
}

interface PollSwingViewProps {
  pollId: string;
  onClose: () => void;
}

const REFRESH_MS = 3000;

const formatNumber = (value: number) => String(Math.round(value * 10) / 10);

const formatSwing = (value: number) =>
  `${value > 0 ? "▲ +" : value < 0 ? "▼ " : ""}${formatNumber(value)} pts`;

const swingColor = (value: number) =>
  value > 0
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : value < 0
    ? "bg-red-50 text-red-700 border-red-200"
    : "bg-gray-100 text-gray-600 border-gray-200";

const describeSide = (side: SwingSide | null) =>
  side ? `${side.total_votes} votes` : "Not created yet";

// Explains why there is no swing to show yet; null once both polls have votes.
const getPendingMessage = (data: PollSwing) => {
  if (!data.before) return "The Before poll has not been created yet.";
  if (!data.after) {
    return "The After poll has not been created yet. Create it with the same question and options.";
  }
  if (data.before.total_votes === 0) return "Waiting for votes in the Before poll.";
  if (data.after.total_votes === 0) return "Waiting for votes in the After poll.";
  return null;
};

function SwingBar({
  label,
  percent,
  votes,
  barClass,
  large,
}: {
  label: string;
  percent: number;
  votes: number;
  barClass: string;
  large: boolean;
}) {
  return (
    <div className={`flex items-center gap-3 ${large ? "text-sm sm:text-lg" : "text-xs"}`}>
      <span className={`shrink-0 font-semibold opacity-80 ${large ? "w-16" : "w-11"}`}>{label}</span>
      <div
        className={`flex-1 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden ${
          large ? "h-5" : "h-2.5"
        }`}
        style={large ? { backgroundColor: "#F1E8EF" } : undefined}
      >
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out ${barClass}`}
          style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
        />
      </div>
      <span className={`shrink-0 text-right whitespace-nowrap ${large ? "w-32" : "w-24"}`}>
        <span className="font-bold">{formatNumber(percent)}%</span>{" "}
        <span className="opacity-70">({votes})</span>
      </span>
    </div>
  );
}

function SwingResults({ data, large = false }: { data: PollSwing; large?: boolean }) {
  const pendingMessage = getPendingMessage(data);

  return (
    <div className={large ? "space-y-4" : "space-y-3"}>
      {pendingMessage && (
        <p
          className={`rounded-xl border border-amber-200 bg-amber-50 text-amber-800 font-medium ${
            large ? "p-4 text-base" : "p-3 text-xs"
          }`}
        >
          {pendingMessage}
        </p>
      )}

      {data.options.map((opt, idx) => (
        <div
          key={`${idx}-${opt.text}`}
          className={
            large
              ? "bg-white border border-[#EADDE7] shadow-xs rounded-2xl p-4 sm:p-5 space-y-2.5"
              : "p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 space-y-2"
          }
        >
          <div className="flex items-center justify-between gap-3">
            <span className={`font-bold ${large ? "text-lg sm:text-2xl" : "text-sm"}`}>
              {String.fromCharCode(65 + idx)}. {opt.text}
            </span>
            {!pendingMessage && (
              <span
                title="Change in percentage points from Before to After"
                className={`shrink-0 rounded-full border font-bold whitespace-nowrap ${swingColor(opt.swing)} ${
                  large ? "px-4 py-1 text-base sm:text-xl" : "px-2.5 py-0.5 text-xs"
                }`}
              >
                {formatSwing(opt.swing)}
              </span>
            )}
          </div>
          {data.before && (
            <SwingBar
              label="Before"
              percent={opt.before_percent}
              votes={opt.before_votes}
              barClass="bg-gray-400"
              large={large}
            />
          )}
          {data.after && (
            <SwingBar
              label="After"
              percent={opt.after_percent}
              votes={opt.after_votes}
              barClass="bg-gradient-to-r from-[#AA2D7B] to-[#D85A9A]"
              large={large}
            />
          )}
        </div>
      ))}
    </div>
  );
}

/** Before/after poll comparison: a dialog that can be switched to a fullscreen stage view. */
export default function PollSwingView({ pollId, onClose }: PollSwingViewProps) {
  const [data, setData] = useState<PollSwing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isStageView, setIsStageView] = useState(false);

  // Refresh until closed; each request starts only after the previous one has finished.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const result: PollSwing = await getPollSwing(pollId);
        if (cancelled) return;
        setData(result);
        setError(null);
      } catch (err: any) {
        if (cancelled) return;
        setError(err?.message || "Failed to load poll swing.");
      }
      timer = setTimeout(load, REFRESH_MS);
    };

    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pollId]);

  const handleBack = useCallback(() => {
    if (isStageView) setIsStageView(false);
    else onClose();
  }, [isStageView, onClose]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleBack();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [handleBack]);

  const errorBanner = error && (
    <p role="alert" className="mb-4 p-3 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-medium">
      {data ? `Could not refresh, showing the last results. ${error}` : error}
    </p>
  );

  if (isStageView && data) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Poll swing stage view"
        className="fixed inset-0 z-50 flex flex-col overflow-y-auto animate-in fade-in duration-200"
        style={{ backgroundColor: "#FAF7F9", color: "#55355E" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 sm:px-8 py-4 sm:py-5 border-b border-[#EADDE7] bg-white shadow-xs">
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#AA2D7B]/10 text-[#AA2D7B] border border-[#AA2D7B]/20">
            BEFORE / AFTER SWING
          </span>
          <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-bold">
            <span>Before: {describeSide(data.before)}</span>
            <span className="text-[#AA2D7B]">After: {describeSide(data.after)}</span>
            <button
              type="button"
              onClick={() => setIsStageView(false)}
              className="px-3.5 py-1.5 text-xs font-bold text-white bg-[#AA2D7B] hover:bg-[#8E2566] rounded-lg transition-colors cursor-pointer"
            >
              ✕ Close Stage View
            </button>
          </div>
        </div>
        <div className="flex-1 flex flex-col justify-center max-w-5xl w-full mx-auto p-6 sm:p-12">
          {errorBanner}
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight mb-8">
            {data.question}
          </h1>
          <SwingResults data={data} large />
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Poll swing"
        className="w-full max-w-xl max-h-[92vh] bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-sm font-bold text-gray-900 dark:text-white">Poll Swing</h3>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              How answers changed between the Before and After polls
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-5 overflow-y-auto">
          {errorBanner}
          {!data && !error && (
            <p className="py-10 text-center text-xs text-gray-500 dark:text-gray-400">Loading swing...</p>
          )}
          {data && (
            <>
              <h4 className="text-base font-bold text-gray-900 dark:text-white leading-snug mb-3">
                {data.question}
              </h4>
              <div className="grid grid-cols-2 gap-3 mb-4">
                {(["before", "after"] as const).map((side) => (
                  <div
                    key={side}
                    className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                      {side}
                      {data[side] && ` • ID #${data[side].poll_id}`}
                    </p>
                    <p className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">
                      {describeSide(data[side])}
                    </p>
                  </div>
                ))}
              </div>
              <SwingResults data={data} />
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => setIsStageView(true)}
            disabled={!data}
            className="px-4 py-2 text-xs font-bold text-white bg-[#AA2D7B] hover:bg-[#8e2466] rounded-lg transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Stage View
          </button>
        </div>
      </div>
    </div>
  );
}
