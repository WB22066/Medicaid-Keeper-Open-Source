import { VoiceSession, VoiceSessionState, ExtractedActivity } from "./types";
import { VOICE_CONFIG } from "./config";

const sessions = new Map<string, VoiceSession>();

let cleanupTimer: ReturnType<typeof setInterval> | null = null;

function startCleanup() {
  if (cleanupTimer) return;
  cleanupTimer = setInterval(() => {
    const now = Date.now();
    const keys = Array.from(sessions.keys());
    for (const sid of keys) {
      const session = sessions.get(sid);
      if (session && now - session.createdAt.getTime() > VOICE_CONFIG.sessionTtlMs) {
        sessions.delete(sid);
      }
    }
  }, VOICE_CONFIG.sessionCleanupIntervalMs);
}

export function getSession(callSid: string): VoiceSession | undefined {
  return sessions.get(callSid);
}

export function createSession(callSid: string, from: string, to: string): VoiceSession {
  startCleanup();
  const session: VoiceSession = {
    callSid,
    from,
    to,
    state: "greeting",
    transcript: null,
    extracted: null,
    confirmationAttempts: 0,
    createdAt: new Date(),
    enrolleeUserId: null,
    language: "en",
    recordingStarted: false,
    baseUrl: null,
    currentRecordingSid: null,
    activityConfirmed: false,
    exemptionMessages: [],
    redeterminationMessages: [],
    messageIndex: 0,
    currentMessageType: null,
    pendingReply: null,
  };
  sessions.set(callSid, session);
  return session;
}

export function updateSession(callSid: string, updates: Partial<VoiceSession>): VoiceSession | undefined {
  const session = sessions.get(callSid);
  if (!session) return undefined;
  Object.assign(session, updates);
  return session;
}

export function deleteSession(callSid: string): void {
  sessions.delete(callSid);
}
