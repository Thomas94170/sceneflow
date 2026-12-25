export type VoiceLanguage = "en" | "fr" | "ar" | "zh" | "es";
export type VoiceGender = "male" | "female";

export interface StarterVoice {
  id: string;
  name: string;
  language: VoiceLanguage;
  languageLabel: string;
  gender: VoiceGender;
  tone: string;
  sampleLine: string;
  providerVoiceId: string;
}

export const VOICE_LANGUAGES: VoiceLanguage[] = ["en", "fr", "ar", "zh", "es"];

export const VOICE_LANGUAGE_LABELS: Record<VoiceLanguage, string> = {
  en: "English",
  fr: "French",
  ar: "Arabic",
  zh: "Chinese",
  es: "Spanish",
};

export const STARTER_VOICES: StarterVoice[] = [
  // English
  {
    id: "starter-en-female",
    name: "Aria",
    language: "en",
    languageLabel: "English",
    gender: "female",
    tone: "Clear, confident narrator",
    sampleLine: "Turn one brief into high-retention videos in seconds.",
    providerVoiceId: "21m00Tcm4TlvDq8ikWAM",
  },
  {
    id: "starter-en-male",
    name: "Marcus",
    language: "en",
    languageLabel: "English",
    gender: "male",
    tone: "Warm, authoritative host",
    sampleLine: "Let's break down the three metrics that actually move retention.",
    providerVoiceId: "TxGEqnHWrfWFTfGW9XjX",
  },

  // French
  {
    id: "starter-fr-female",
    name: "Camille",
    language: "fr",
    languageLabel: "French",
    gender: "female",
    tone: "Naturelle, dynamique",
    sampleLine: "Voici comment transformer un article en vidéo claire en une minute.",
    providerVoiceId: "EXAVITQu4vr4xnSDxMaL",
  },
  {
    id: "starter-fr-male",
    name: "Lucas",
    language: "fr",
    languageLabel: "French",
    gender: "male",
    tone: "Posé, journaliste",
    sampleLine: "Regardons ensemble les chiffres vérifiés de cette étude.",
    providerVoiceId: "VR6AewLTigWG4xSOukaG",
  },

  // Arabic
  {
    id: "starter-ar-female",
    name: "Layla",
    language: "ar",
    languageLabel: "Arabic",
    gender: "female",
    tone: "Expressive, modern broadcast",
    sampleLine: "حوّل أفكارك إلى فيديوهات احترافية بلغات متعددة بسهولة.",
    providerVoiceId: "AZnzlk1XvdvUeBnXmlld",
  },
  {
    id: "starter-ar-male",
    name: "Tariq",
    language: "ar",
    languageLabel: "Arabic",
    gender: "male",
    tone: "Deep, clear presenter",
    sampleLine: "إليك ملخصاً سريعاً لأهم الأخبار التقنية هذا الأسبوع.",
    providerVoiceId: "ErXwobaYiN019PkySvjV",
  },

  // Chinese
  {
    id: "starter-zh-female",
    name: "Mei",
    language: "zh",
    languageLabel: "Chinese",
    gender: "female",
    tone: "Crisp, engaging storyteller",
    sampleLine: "只需几秒钟，把你的文章变成高留存率的短视频。",
    providerVoiceId: "MF3mGyEYCl7XYWbV9V6O",
  },
  {
    id: "starter-zh-male",
    name: "Wei",
    language: "zh",
    languageLabel: "Chinese",
    gender: "male",
    tone: "Calm, analytical explainer",
    sampleLine: "让我们用三个真实案例拆解这项新功能。",
    providerVoiceId: "yoZ06aMxZJJ28mfd3POQ",
  },

  // Spanish
  {
    id: "starter-es-female",
    name: "Sofía",
    language: "es",
    languageLabel: "Spanish",
    gender: "female",
    tone: "Bright, conversational",
    sampleLine: "Convierte cualquier idea en un video listo para publicar hoy.",
    providerVoiceId: "jsCqWAovK2LkecY7zXl4",
  },
  {
    id: "starter-es-male",
    name: "Mateo",
    language: "es",
    languageLabel: "Spanish",
    gender: "male",
    tone: "Steady, documentary",
    sampleLine: "Analizamos los datos clave detrás de esta tendencia.",
    providerVoiceId: "onwK4e9ZLuTAKqWW03F9",
  },
];

export function filterStarterVoices(filters: {
  language?: string;
  gender?: string;
  query?: string;
}): StarterVoice[] {
  const q = (filters.query ?? "").trim().toLowerCase();
  return STARTER_VOICES.filter((v) => {
    if (filters.language && filters.language !== "all" && v.language !== filters.language) {
      return false;
    }
    if (filters.gender && filters.gender !== "all" && v.gender !== filters.gender) {
      return false;
    }
    if (
      q &&
      !v.name.toLowerCase().includes(q) &&
      !v.languageLabel.toLowerCase().includes(q) &&
      !v.tone.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
}
