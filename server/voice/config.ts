export const VOICE_CONFIG = {
  voice: "Google.en-US-Neural2-F" as const,
  language: "en-US" as const,

  gatherTimeout: 5,
  gatherMaxLength: 60,
  speechModel: "phone_call" as const,

  maxConfirmationAttempts: 2,

  maxCallDurationSeconds: 60,

  sessionTtlMs: 10 * 60 * 1000,
  sessionCleanupIntervalMs: 5 * 60 * 1000,
};
