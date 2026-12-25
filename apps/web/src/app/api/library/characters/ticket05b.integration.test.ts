import {
  PGlite,
  vector,
  eq,
  createPgliteDrizzle,
  createWorkspaceWithPlaybook,
  runMigrations,
  schema,
  type DrizzleDb,
} from "@sceneflow/db";
import {
  handleCreateConsentChallenge,
  handleVerifyConsent,
  resetConsentIdempotencyForTests,
} from "@/lib/consent-handlers";
import {
  matchesChallengeCode,
  verifyConsentDocumentText,
  verifyConsentVideoTranscript,
} from "@/lib/consent-verifier";
import { handleCreateCharacter, resetCharacterIdempotencyForTests } from "@/lib/library-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { createR2PresignedUrl } from "@/lib/storage";
import { handlePresignUpload } from "@/lib/upload-handlers";

describe("Ticket 05b — Consent Verification Pipeline", () => {
  let db: DrizzleDb;
  let wsId: string;

  beforeAll(async () => {
    const client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const { workspace: ws } = await createWorkspaceWithPlaybook(db, {
      name: "Consent Studio",
      playbookType: "creator",
      ownerUserId: "consent_owner",
    });
    wsId = ws.id;
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    resetConsentIdempotencyForTests();
    resetCharacterIdempotencyForTests();
  });

  describe("Unit tests: consent-verifier", () => {
    it("rejects video shorter than 5s or longer than 15s and missing audio", () => {
      const short = verifyConsentVideoTranscript({
        transcript: "Je soussigne Thomas Martin autorise SceneFlow avatar voix code 4829",
        declaredName: "Thomas Martin",
        challengeCode: "4829",
        durationSec: 3,
      });
      expect(short.valid).toBe(false);

      const long = verifyConsentVideoTranscript({
        transcript: "Je soussigne Thomas Martin autorise SceneFlow avatar voix code 4829",
        declaredName: "Thomas Martin",
        challengeCode: "4829",
        durationSec: 20,
      });
      expect(long.valid).toBe(false);

      const muted = verifyConsentVideoTranscript({
        transcript: "Je soussigne Thomas Martin autorise SceneFlow avatar voix code 4829",
        declaredName: "Thomas Martin",
        challengeCode: "4829",
        durationSec: 8,
        hasAudio: false,
      });
      expect(muted.valid).toBe(false);
    });

    it("accepts FR and EN phrases with digits or spoken words for 4-digit code", () => {
      const frDigits = verifyConsentVideoTranscript({
        transcript:
          "Je soussigné Thomas Martin, autorise la création et l'utilisation de mon avatar et de ma voix sur SceneFlow, code 4829.",
        declaredName: "Thomas Martin",
        challengeCode: "4829",
        durationSec: 9,
      });
      expect(frDigits.valid).toBe(true);

      const enWords = verifyConsentVideoTranscript({
        transcript:
          "I, Thomas Martin, authorize the creation and use of my avatar and voice on SceneFlow, code four eight two nine.",
        declaredName: "Thomas Martin",
        challengeCode: "4829",
        durationSec: 11,
      });
      expect(enWords.valid).toBe(true);
      expect(matchesChallengeCode("code quatre huit deux neuf", "4829")).toBe(true);
    });

    it("validates signed document OCR text and rejects mismatched name", () => {
      const ok = verifyConsentDocumentText({
        extractedText: "Attestation SceneFlow: Je soussigné Thomas Martin autorise l'utilisation de mon avatar.",
        declaredName: "Thomas Martin",
      });
      expect(ok.valid).toBe(true);

      const badName = verifyConsentDocumentText({
        extractedText: "Attestation SceneFlow: Je soussigné Jane Doe autorise l'utilisation de mon avatar.",
        declaredName: "Thomas Martin",
      });
      expect(badName.valid).toBe(false);
    });

    it("generates AWS SigV4 presigned PUT and GET URLs for Cloudflare R2", () => {
      const putUrl = createR2PresignedUrl({
        method: "PUT",
        key: "consent/ws-123/test.mp4",
        accountId: "acc123",
        accessKeyId: "key123",
        secretAccessKey: "secret123",
        bucketName: "sceneflow-media",
      });
      expect(putUrl).toContain("https://acc123.r2.cloudflarestorage.com/sceneflow-media/consent/ws-123/test.mp4");
      expect(putUrl).toContain("X-Amz-Algorithm=AWS4-HMAC-SHA256");
      expect(putUrl).toContain("X-Amz-Signature=");
    });
  });

  describe("Integration & DB Blast-Radius", () => {
    it("presigns consent uploads under private consent/{workspaceId}/ prefix", async () => {
      const res = await handlePresignUpload(
        new Request("http://localhost/api/uploads/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: wsId,
            userId: "consent_owner",
            purpose: "consent",
            fileName: "consent-video.mp4",
            contentType: "video/mp4",
            fileSizeBytes: 1024 * 500,
          }),
        }),
        { db },
      );
      expect(res.status).toBe(201);
      const data = (await res.json()) as { key: string };
      expect(data.key).toMatch(new RegExp(`^consent/${wsId}/.+\\.mp4$`));
    });

    it("enforces challenge lifecycle, retries transient ASR, rejects 422 without consuming, and persists audit trail", async () => {
      const challengeRes = await handleCreateConsentChallenge(
        new Request("http://localhost/api/library/characters/consent-challenge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId: wsId, userId: "consent_owner" }),
        }),
        { db },
      );
      expect(challengeRes.status).toBe(201);
      const { challengeId, code } = (await challengeRes.json()) as { challengeId: string; code: string };
      expect(code).toMatch(/^\d{4}$/);

      // 422 on wrong spoken phrase must NOT consume the challenge
      const badRes = await handleVerifyConsent(
        new Request("http://localhost/api/library/characters/verify-consent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: wsId,
            userId: "consent_owner",
            declaredName: "Thomas Martin",
            consentType: "video_declaration",
            consentVerificationUrl: "https://r2.sceneflow.local/consent/bad.mp4",
            challengeId,
            durationSec: 8,
          }),
        }),
        {
          db,
          transcribeVideo: async () => ({
            transcript: "Bonjour je parle de tout autre chose",
            durationSec: 8,
            hasAudio: true,
          }),
        },
      );
      expect(badRes.status).toBe(422);

      // Transient ASR error retries up to 3 attempts and succeeds
      let asrAttempts = 0;
      const okRes = await handleVerifyConsent(
        new Request("http://localhost/api/library/characters/verify-consent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: wsId,
            userId: "consent_owner",
            idempotencyKey: "verify-idem-1",
            declaredName: "Thomas Martin",
            consentType: "video_declaration",
            consentVerificationUrl: "https://r2.sceneflow.local/consent/ok.mp4",
            challengeId,
            durationSec: 10,
          }),
        }),
        {
          db,
          retryBackoffMs: 0,
          transcribeVideo: async () => {
            asrAttempts += 1;
            if (asrAttempts < 2) {
              throw new Error("503 transient ASR error");
            }
            return {
              transcript: `Je soussigné Thomas Martin autorise mon avatar et ma voix sur SceneFlow code ${code}`,
              durationSec: 10,
              hasAudio: true,
            };
          },
        },
      );
      expect(okRes.status).toBe(200);
      expect(asrAttempts).toBe(2);
      const verifyPayload = (await okRes.json()) as {
        verified: boolean;
        consentStatus: "verified";
        consentType: "video_declaration";
        consentChallengeId: string;
        declaredName: string;
        extractedText: string;
        verifiedAt: string;
      };
      expect(verifyPayload.verified).toBe(true);
      expect(verifyPayload.consentStatus).toBe("verified");

      // Idempotency key returns cached 200 without re-consuming
      const dupRes = await handleVerifyConsent(
        new Request("http://localhost/api/library/characters/verify-consent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: wsId,
            userId: "consent_owner",
            idempotencyKey: "verify-idem-1",
            declaredName: "Thomas Martin",
            consentType: "video_declaration",
            consentVerificationUrl: "https://r2.sceneflow.local/consent/ok.mp4",
            challengeId,
            durationSec: 10,
          }),
        }),
        { db },
      );
      expect(dupRes.status).toBe(200);

      // Replaying consumed challenge with a new idempotency key is rejected (403)
      const replayRes = await handleVerifyConsent(
        new Request("http://localhost/api/library/characters/verify-consent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: wsId,
            userId: "consent_owner",
            idempotencyKey: "verify-idem-replay",
            declaredName: "Thomas Martin",
            consentType: "video_declaration",
            consentVerificationUrl: "https://r2.sceneflow.local/consent/ok.mp4",
            challengeId,
            durationSec: 10,
          }),
        }),
        { db },
      );
      expect(replayRes.status).toBe(403);

      // Persist character with verified consent audit trail
      const charRes = await handleCreateCharacter(
        new Request("http://localhost/api/library/characters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: wsId,
            userId: "consent_owner",
            name: "Thomas Avatar",
            prompt: "Real photo and voice",
            isRealLikeness: true,
            realPhotoUrl: "https://r2.sceneflow.local/uploads/thomas.jpg",
            consentVerificationUrl: "https://r2.sceneflow.local/consent/ok.mp4",
            consentType: verifyPayload.consentType,
            consentStatus: verifyPayload.consentStatus,
            consentDeclaredName: verifyPayload.declaredName,
            consentExtractedText: verifyPayload.extractedText,
            consentVerifiedAt: verifyPayload.verifiedAt,
            consentChallengeId: verifyPayload.consentChallengeId,
          }),
        }),
        { db },
      );
      expect(charRes.status).toBe(201);
      const { character } = (await charRes.json()) as { character: { id: string } };
      const [row] = await db
        .select()
        .from(schema.libraryCharacters)
        .where(eq(schema.libraryCharacters.id, character.id));
      expect(row.consentStatus).toBe("verified");
      expect(row.consentType).toBe("video_declaration");
      expect(row.consentDeclaredName).toBe("Thomas Martin");
      expect(row.consentChallengeId).toBe(challengeId);
    });

    it("enforces 429 rate limiting on verify-consent", async () => {
      let lastStatus = 0;
      for (let i = 0; i < 11; i++) {
        const res = await handleVerifyConsent(
          new Request("http://localhost/api/library/characters/verify-consent", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              workspaceId: wsId,
              userId: "non_member",
              declaredName: "Thomas Martin",
              consentType: "signed_document",
              consentVerificationUrl: "https://r2.sceneflow.local/consent/doc.pdf",
            }),
          }),
          { db },
        );
        lastStatus = res.status;
      }
      expect(lastStatus).toBe(429);
    });
  });
});
