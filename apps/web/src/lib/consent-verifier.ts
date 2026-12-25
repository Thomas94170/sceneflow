export const MIN_CONSENT_VIDEO_SEC = 5;
export const MAX_CONSENT_VIDEO_SEC = 15;
export const CONSENT_CHALLENGE_TTL_MS = 15 * 60 * 1000;

export type ConsentType = "video_declaration" | "signed_document";

export interface ConsentMatchResult {
  valid: boolean;
  reason?: string;
}

const DIGIT_WORDS_FR: Record<string, string> = {
  "0": "zero",
  "1": "un",
  "2": "deux",
  "3": "trois",
  "4": "quatre",
  "5": "cinq",
  "6": "six",
  "7": "sept",
  "8": "huit",
  "9": "neuf",
};

const DIGIT_WORDS_EN: Record<string, string> = {
  "0": "zero",
  "1": "one",
  "2": "two",
  "3": "three",
  "4": "four",
  "5": "five",
  "6": "six",
  "7": "seven",
  "8": "eight",
  "9": "nine",
};

/** Normalize text by stripping diacritics, punctuation, and extra whitespace. */
export function normalizeConsentText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Check whether at least 80% of the declared name tokens appear in the transcript/OCR text. */
export function matchesDeclaredName(normalizedText: string, declaredName: string): boolean {
  const nameTokens = normalizeConsentText(declaredName)
    .split(" ")
    .filter((t) => t.length >= 2);
  if (nameTokens.length === 0) return false;
  const matched = nameTokens.filter((token) => normalizedText.includes(token)).length;
  return matched / nameTokens.length >= 0.8;
}

/** Check whether the 4-digit challenge code appears as digits or digit-by-digit words (FR/EN). */
export function matchesChallengeCode(normalizedText: string, code: string): boolean {
  if (!/^\d{4}$/.test(code)) return false;
  if (normalizedText.includes(code)) return true;

  const compactDigits = normalizedText.replace(/\s+/g, "");
  if (compactDigits.includes(code)) return true;

  const spacedDigits = code.split("").join(" ");
  if (normalizedText.includes(spacedDigits)) return true;

  const frWords = code
    .split("")
    .map((d) => DIGIT_WORDS_FR[d])
    .join(" ");
  const enWords = code
    .split("")
    .map((d) => DIGIT_WORDS_EN[d])
    .join(" ");

  return normalizedText.includes(frWords) || normalizedText.includes(enWords);
}

/** Validate a 5-15s video declaration transcript against name, FR/EN consent phrase, and 4-digit code. */
export function verifyConsentVideoTranscript(input: {
  transcript: string;
  declaredName: string;
  challengeCode: string;
  durationSec?: number;
  hasAudio?: boolean;
}): ConsentMatchResult {
  if (input.hasAudio === false) {
    return { valid: false, reason: "Consent video must contain an audible voice track" };
  }
  if (
    typeof input.durationSec === "number" &&
    (input.durationSec < MIN_CONSENT_VIDEO_SEC - 0.5 || input.durationSec > MAX_CONSENT_VIDEO_SEC + 0.5)
  ) {
    return {
      valid: false,
      reason: `Consent video duration must be between ${MIN_CONSENT_VIDEO_SEC}s and ${MAX_CONSENT_VIDEO_SEC}s`,
    };
  }

  const normalized = normalizeConsentText(input.transcript);
  if (!normalized) {
    return { valid: false, reason: "Empty speech transcript from consent video" };
  }
  if (!matchesDeclaredName(normalized, input.declaredName)) {
    return { valid: false, reason: "Declared full name was not clearly spoken in the consent video" };
  }

  const hasAuthorize = normalized.includes("autorise") || normalized.includes("authorize");
  const hasBrand = normalized.includes("sceneflow") || normalized.includes("scene flow");
  const hasLikeness =
    normalized.includes("avatar") || normalized.includes("voix") || normalized.includes("voice");

  if (!hasAuthorize || !hasBrand || !hasLikeness) {
    return {
      valid: false,
      reason: "Consent video must clearly state authorization for SceneFlow avatar and voice",
    };
  }

  if (!matchesChallengeCode(normalized, input.challengeCode)) {
    return {
      valid: false,
      reason: `Consent video must clearly state the 4-digit challenge code (${input.challengeCode})`,
    };
  }

  return { valid: true };
}

/** Validate extracted OCR/PDF text for a signed consent document. */
export function verifyConsentDocumentText(input: {
  extractedText: string;
  declaredName: string;
  challengeCode?: string;
}): ConsentMatchResult {
  const normalized = normalizeConsentText(input.extractedText);
  if (!normalized) {
    return { valid: false, reason: "No readable text found in signed consent document" };
  }
  if (!matchesDeclaredName(normalized, input.declaredName)) {
    return { valid: false, reason: "Declared full name was not found in the consent document" };
  }

  const hasAuthorize =
    normalized.includes("autorise") ||
    normalized.includes("authorize") ||
    normalized.includes("consent") ||
    normalized.includes("attestation");
  const hasBrand = normalized.includes("sceneflow") || normalized.includes("scene flow");

  if (!hasAuthorize || !hasBrand) {
    return {
      valid: false,
      reason: "Consent document must mention SceneFlow and explicit authorization",
    };
  }

  if (input.challengeCode && !matchesChallengeCode(normalized, input.challengeCode)) {
    return {
      valid: false,
      reason: `Consent document must include the 4-digit challenge code (${input.challengeCode})`,
    };
  }

  return { valid: true };
}
