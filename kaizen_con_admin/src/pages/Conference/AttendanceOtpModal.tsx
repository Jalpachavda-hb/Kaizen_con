import { useEffect, useState } from "react";
import { generateAttendanceOtp } from "../../api/ApiPath";

/** valid_seconds limits from POST /api/attendance/otp. */
const MIN_SECONDS = 10;
const MAX_SECONDS = 14400;
const DEFAULT_SECONDS = 900;

const PRESETS = [
  { label: "30 sec", seconds: 30 },
  { label: "1 min", seconds: 60 },
  { label: "5 min", seconds: 300 },
  { label: "15 min", seconds: 900 },
  { label: "30 min", seconds: 1800 },
  { label: "1 hour", seconds: 3600 },
];

interface AttendanceOtp {
  schedules_id: number;
  session_title?: string | null;
  otp: string;
  created_at: string;
  expires_at: string;
}

interface AttendanceOtpModalProps {
  session: { id: number; title?: string };
  onClose: () => void;
}

const formatDuration = (totalSeconds: number) => {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
};

export default function AttendanceOtpModal({ session, onClose }: AttendanceOtpModalProps) {
  const [validSeconds, setValidSeconds] = useState(String(DEFAULT_SECONDS));
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otp, setOtp] = useState<AttendanceOtp | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [copied, setCopied] = useState(false);

  // Live countdown until the code expires
  useEffect(() => {
    if (!otp) return;
    const expiresAt = new Date(otp.expires_at).getTime();
    const tick = () => setRemaining(Math.max(0, (expiresAt - Date.now()) / 1000));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [otp]);

  const handleGenerate = async () => {
    setError(null);
    const seconds = Number(validSeconds);
    if (!Number.isInteger(seconds) || seconds < MIN_SECONDS || seconds > MAX_SECONDS) {
      setError(`Valid time must be a whole number between ${MIN_SECONDS} and ${MAX_SECONDS} seconds.`);
      return;
    }

    setIsGenerating(true);
    try {
      const res = await generateAttendanceOtp(session.id, seconds);
      const result: AttendanceOtp | undefined = Array.isArray(res?.results) ? res.results[0] : res?.results;
      if (!result?.otp) throw new Error(res?.message || "The server did not return an attendance code.");
      setOtp(result);
      setCopied(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to generate attendance code.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!otp) return;
    try {
      await navigator.clipboard.writeText(otp.otp);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const isExpired = otp !== null && remaining <= 0;
  const secondsNum = Number(validSeconds);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/50 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-2xl w-full max-w-md flex flex-col overflow-hidden animate-fadeIn my-auto text-xs">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 bg-[#faedf5]/30">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-gray-900 dark:text-white">Attendance Code</h3>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
              {session.title || `Session #${session.id}`}
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={isGenerating}
            className="text-gray-400 hover:text-gray-600 text-sm cursor-pointer disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4">
          {otp && (
            <div
              className={`rounded-xl border p-4 text-center ${
                isExpired
                  ? "border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-800/60"
                  : "border-[#AA2D7B]/30 bg-[#faedf5]/50 dark:bg-pink-950/30"
              }`}
            >
              <div className="text-[10px] uppercase font-semibold tracking-wider text-gray-500 dark:text-gray-400">
                {isExpired ? "Code expired" : "Share this code with delegates"}
              </div>
              <div
                className={`mt-1 font-mono text-4xl font-bold tracking-[0.4em] pl-[0.4em] ${
                  isExpired ? "text-gray-400 line-through" : "text-[#AA2D7B] dark:text-[#D85A9A]"
                }`}
              >
                {otp.otp}
              </div>
              <div className="mt-2 flex items-center justify-center gap-3">
                <span className={`font-semibold ${isExpired ? "text-gray-500" : "text-gray-700 dark:text-gray-200"}`}>
                  {isExpired ? "Generate a new code below" : `Expires in ${formatDuration(remaining)}`}
                </span>
                {!isExpired && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="px-2 py-0.5 rounded-md border border-[#AA2D7B]/30 text-[#AA2D7B] hover:bg-[#faedf5] font-semibold cursor-pointer"
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                )}
              </div>
              <div className="mt-1 text-[10px] text-gray-400">
                Valid until {new Date(otp.expires_at).toLocaleTimeString()}
              </div>
            </div>
          )}

          <div>
            <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Valid for (seconds)
            </label>
            <input
              type="number"
              min={MIN_SECONDS}
              max={MAX_SECONDS}
              step={1}
              value={validSeconds}
              onChange={(e) => setValidSeconds(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 dark:bg-gray-900 rounded-lg focus:outline-none focus:border-[#AA2D7B]"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {PRESETS.map((p) => (
                <button
                  key={p.seconds}
                  type="button"
                  onClick={() => setValidSeconds(String(p.seconds))}
                  className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer transition-colors ${
                    secondsNum === p.seconds
                      ? "bg-[#AA2D7B] border-[#AA2D7B] text-white"
                      : "border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-gray-400 mt-1.5">
              Between {MIN_SECONDS} seconds and 4 hours ({MAX_SECONDS} seconds).
            </p>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 border-t border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-800/80">
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            className="px-3.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer disabled:opacity-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className="px-4 py-1.5 rounded-lg bg-[#AA2D7B] hover:bg-[#D85A9A] text-white font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center gap-2"
          >
            {isGenerating && (
              <span className="w-3 h-3 rounded-full border-2 border-white/40 border-t-white animate-spin" />
            )}
            {otp ? "Generate New Code" : "Generate Code"}
          </button>
        </div>
      </div>
    </div>
  );
}
