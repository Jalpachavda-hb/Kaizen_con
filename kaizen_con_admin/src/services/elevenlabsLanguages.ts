/**
 * Language table shared by ElevenLabs Scribe (STT), ElevenLabs TTS and the
 * browser Web Speech API. Each engine expects a different code format:
 *   - Scribe STT   : ISO 639-3 ("hin", "guj")       -> `scribe`
 *   - TTS          : ISO 639-1 ("hi", "gu")          -> `iso1`
 *   - Web Speech   : BCP-47    ("hi-IN", "gu-IN")    -> `bcp47`
 *
 * TTS model support:
 *   - eleven_multilingual_v2 : 29 languages (includes Hindi, NOT Gujarati)
 *   - eleven_v3              : 70+ languages (includes Gujarati, Marathi, Bengali...)
 * `ttsModel` is the best model that can actually speak that language.
 */

export type TtsModelId = "eleven_multilingual_v2" | "eleven_v3";

export interface AppLanguage {
  id: string; // stable id used in UI state (= iso1, or "auto")
  label: string;
  nativeLabel: string;
  iso1: string;
  scribe: string; // "" = let Scribe auto-detect
  bcp47: string;
  ttsModel: TtsModelId | null; // null = no TTS (auto-detect entry)
  sampleText: string;
}

export const AUTO_LANGUAGE_ID = "auto";

export const APP_LANGUAGES: AppLanguage[] = [
  { id: AUTO_LANGUAGE_ID, label: "Auto-detect", nativeLabel: "Auto", iso1: "", scribe: "", bcp47: "", ttsModel: null, sampleText: "" },
  { id: "en", label: "English", nativeLabel: "English", iso1: "en", scribe: "eng", bcp47: "en-US", ttsModel: "eleven_multilingual_v2", sampleText: "Welcome to Kaizen Con. The session will begin shortly." },
  { id: "hi", label: "Hindi", nativeLabel: "हिन्दी", iso1: "hi", scribe: "hin", bcp47: "hi-IN", ttsModel: "eleven_multilingual_v2", sampleText: "काइज़ेन कॉन में आपका स्वागत है। सत्र जल्द ही शुरू होगा।" },
  { id: "gu", label: "Gujarati", nativeLabel: "ગુજરાતી", iso1: "gu", scribe: "guj", bcp47: "gu-IN", ttsModel: "eleven_v3", sampleText: "કાઇઝેન કોનમાં આપનું સ્વાગત છે. સત્ર ટૂંક સમયમાં શરૂ થશે." },
  { id: "mr", label: "Marathi", nativeLabel: "मराठी", iso1: "mr", scribe: "mar", bcp47: "mr-IN", ttsModel: "eleven_v3", sampleText: "कायझेन कॉनमध्ये आपले स्वागत आहे. सत्र लवकरच सुरू होईल." },
  { id: "ta", label: "Tamil", nativeLabel: "தமிழ்", iso1: "ta", scribe: "tam", bcp47: "ta-IN", ttsModel: "eleven_multilingual_v2", sampleText: "கைசென் கானுக்கு வரவேற்கிறோம். அமர்வு விரைவில் தொடங்கும்." },
  { id: "bn", label: "Bengali", nativeLabel: "বাংলা", iso1: "bn", scribe: "ben", bcp47: "bn-IN", ttsModel: "eleven_v3", sampleText: "কাইজেন কনে আপনাকে স্বাগতম। সেশন শীঘ্রই শুরু হবে।" },
  { id: "es", label: "Spanish", nativeLabel: "Español", iso1: "es", scribe: "spa", bcp47: "es-ES", ttsModel: "eleven_multilingual_v2", sampleText: "Bienvenidos a Kaizen Con. La sesión comenzará pronto." },
  { id: "fr", label: "French", nativeLabel: "Français", iso1: "fr", scribe: "fra", bcp47: "fr-FR", ttsModel: "eleven_multilingual_v2", sampleText: "Bienvenue à Kaizen Con. La session va bientôt commencer." },
  { id: "de", label: "German", nativeLabel: "Deutsch", iso1: "de", scribe: "deu", bcp47: "de-DE", ttsModel: "eleven_multilingual_v2", sampleText: "Willkommen bei Kaizen Con. Die Sitzung beginnt in Kürze." },
  { id: "ar", label: "Arabic", nativeLabel: "العربية", iso1: "ar", scribe: "ara", bcp47: "ar-SA", ttsModel: "eleven_multilingual_v2", sampleText: "مرحبًا بكم في كايزن كون. ستبدأ الجلسة قريبًا." },
  { id: "ja", label: "Japanese", nativeLabel: "日本語", iso1: "ja", scribe: "jpn", bcp47: "ja-JP", ttsModel: "eleven_multilingual_v2", sampleText: "カイゼンコンへようこそ。セッションはまもなく始まります。" },
];

export const TTS_LANGUAGES = APP_LANGUAGES.filter((l) => l.ttsModel !== null);

export const getLanguage = (id: string): AppLanguage =>
  APP_LANGUAGES.find((l) => l.id === id) || APP_LANGUAGES[0];

/** Max characters per request, per model (ElevenLabs limits). */
export const TTS_MODEL_CHAR_LIMIT: Record<TtsModelId, number> = {
  eleven_multilingual_v2: 10000,
  eleven_v3: 3000,
};
