const STORAGE_KEY = 'kaizencon.websiteTour';

export function getTourStatus() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.status || null;
  } catch {
    return null;
  }
}

export function setTourStatus(status) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ status, updatedAt: new Date().toISOString() })
    );
  } catch {
    // Storage can be unavailable in private browsing. The tour still runs.
  }
}
