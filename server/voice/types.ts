export type VoiceSessionState =
  | "greeting"
  | "menu"
  | "gathering"
  | "extracting"
  | "confirming"
  | "saving"
  | "reading_exemption_messages"
  | "reading_redet_messages"
  | "awaiting_reply"
  | "confirming_reply"
  | "complete"
  | "error"
  | "demo_offered"
  | "demo_listening"
  | "demo_extracting"
  | "demo_confirming";

export interface ExtractedActivity {
  type: "employment" | "work-programs" | "educational-programs" | "community-service" | null;
  description: string | null;
  hours: number | null;
  startDate: string | null;
  endDate: string | null;
  organizationName: string | null;
  confidence: number;
}

export interface UnreadVoiceMessage {
  noteId: string;
  parentId: string;
  parentType: "exemption" | "redetermination";
  noteText: string;
  authorUsername: string;
  createdAt: string;
}

export interface VoiceSession {
  callSid: string;
  from: string;
  to: string;
  state: VoiceSessionState;
  transcript: string | null;
  extracted: ExtractedActivity | null;
  confirmationAttempts: number;
  createdAt: Date;
  enrolleeUserId: string | null;
  language: string;
  recordingStarted: boolean;
  baseUrl: string | null;
  currentRecordingSid: string | null;
  activityConfirmed: boolean;
  exemptionMessages: UnreadVoiceMessage[];
  redeterminationMessages: UnreadVoiceMessage[];
  messageIndex: number;
  currentMessageType: "exemption" | "redetermination" | null;
  pendingReply: string | null;
}

export interface TwilioWebhookBody {
  CallSid: string;
  From: string;
  To: string;
  CallStatus: string;
  SpeechResult?: string;
  Confidence?: string;
  RecordingUrl?: string;
  RecordingSid?: string;
  RecordingDuration?: string;
  Digits?: string;
}
