import { TwilioWebhookBody, ExtractedActivity } from "./types";
import { getSession, createSession, updateSession } from "./session";
import { extractActivity } from "./nlu";
import {
  greetingTwiml,
  greetingWithMenuTwiml,
  listeningTwiml,
  confirmationTwiml,
  savedTwiml,
  retryTwiml,
  errorTwiml,
  couldNotUnderstandTwiml,
  formatActivitySummary,
  menuTwiml,
  readMessageTwiml,
  captureReplyTwiml,
  confirmReplyTwiml,
  replySavedTwiml,
  messageNavigationTwiml,
  stillThereTwiml,
  demoExampleTwiml,
  demoListeningTwiml,
  demoConfirmationTwiml,
  demoConfirmedTwiml,
  demoRetryTwiml,
  demoGoodbyeTwiml,
} from "./prompts";
import { saveVoiceMessageReply, markMessageAsRead } from "./message-storage";
import { translateMessageText } from "./translate";
import { VOICE_CONFIG } from "./config";
import { saveVoiceActivity, updateVoiceActivityRecording, type SaveVoiceActivityResult } from "./storage";
import { registerPendingAttachment } from "./pending-attachment";
import { smsService } from "../sms-service";
import { lookupCallerByPhone } from "./caller-lookup";
import { getAWSStorageService } from "../aws-s3";
import { getVoiceLanguageConfig, isVoiceLanguageSupported } from "./voice-i18n";
import { v4 as uuidv4 } from "uuid";
import { appConfig } from '../config/app-config';

function resolveLanguage(preferredLanguage: string): string {
  if (isVoiceLanguageSupported(preferredLanguage)) {
    return preferredLanguage;
  }
  console.log(`📞 Voice: Language '${preferredLanguage}' not supported for voice, falling back to English`);
  return "en";
}

async function enforceCallTimeLimit(callSid: string): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) return;

  try {
    await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls/${callSid}.json`,
      {
        method: "POST",
        headers: {
          Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          TimeLimit: String(VOICE_CONFIG.maxCallDurationSeconds),
        }).toString(),
      }
    );
    console.log(`📞 Voice: Set ${VOICE_CONFIG.maxCallDurationSeconds}s time limit on call ${callSid}`);
  } catch (err: any) {
    console.error(`📞 Voice: Failed to set time limit on ${callSid}:`, err.message);
  }
}

export async function handleIncoming(body: TwilioWebhookBody, baseUrl?: string): Promise<string> {
  const { CallSid, From, To } = body;
  console.log(`📞 Voice: Incoming call from ${From} (SID: ${CallSid})`);

  enforceCallTimeLimit(CallSid).catch(() => {});

  const existing = getSession(CallSid);
  if (existing) {
    if (baseUrl) updateSession(CallSid, { baseUrl });
    if (!existing.enrolleeUserId) {
      const caller = await lookupCallerByPhone(From);
      if (caller) {
        const lang = resolveLanguage(caller.preferredLanguage);
        const exemptionMsgs = caller.unreadExemptionMessages.map(m => ({
          noteId: m.noteId, parentId: m.parentId, parentType: m.parentType as "exemption",
          noteText: m.noteText, authorUsername: m.authorUsername, createdAt: m.createdAt,
        }));
        const redetMsgs = caller.unreadRedeterminationMessages.map(m => ({
          noteId: m.noteId, parentId: m.parentId, parentType: m.parentType as "redetermination",
          noteText: m.noteText, authorUsername: m.authorUsername, createdAt: m.createdAt,
        }));
        updateSession(CallSid, {
          enrolleeUserId: caller.userId,
          language: lang,
          exemptionMessages: exemptionMsgs,
          redeterminationMessages: redetMsgs,
        });
        const hasMessages = exemptionMsgs.length > 0 || redetMsgs.length > 0;
        if (hasMessages) {
          updateSession(CallSid, { state: "menu" });
          return greetingWithMenuTwiml({ caller }, exemptionMsgs.length, redetMsgs.length, lang);
        }
        return greetingTwiml({ caller }, lang);
      }
    }
    return greetingTwiml({ caller: null }, existing.language);
  }

  const session = createSession(CallSid, From, To);
  if (baseUrl) updateSession(CallSid, { baseUrl });

  const caller = await lookupCallerByPhone(From);
  if (caller) {
    const lang = resolveLanguage(caller.preferredLanguage);
    const exemptionMsgs = caller.unreadExemptionMessages.map(m => ({
      noteId: m.noteId, parentId: m.parentId, parentType: m.parentType as "exemption",
      noteText: m.noteText, authorUsername: m.authorUsername, createdAt: m.createdAt,
    }));
    const redetMsgs = caller.unreadRedeterminationMessages.map(m => ({
      noteId: m.noteId, parentId: m.parentId, parentType: m.parentType as "redetermination",
      noteText: m.noteText, authorUsername: m.authorUsername, createdAt: m.createdAt,
    }));
    updateSession(CallSid, {
      enrolleeUserId: caller.userId,
      language: lang,
      exemptionMessages: exemptionMsgs,
      redeterminationMessages: redetMsgs,
    });
    const hasMessages = exemptionMsgs.length > 0 || redetMsgs.length > 0;
    console.log(`📞 Voice: Matched caller to ${caller.firstName} ${caller.lastName} (${caller.userId}), language: ${lang}, monthly hours: ${caller.monthlyHours}, exemption: ${caller.activeExemption?.exemptionName || 'none'}, unread exemption msgs: ${exemptionMsgs.length}, unread redet msgs: ${redetMsgs.length}`);
    
    if (hasMessages) {
      updateSession(CallSid, { state: "menu" });
      return greetingWithMenuTwiml({ caller }, exemptionMsgs.length, redetMsgs.length, lang);
    }
    return greetingTwiml({ caller }, lang);
  }

  console.log(`📞 Voice: No enrollee match for ${From} — sending registration SMS, offering demo`);
  sendRegistrationSms(From).catch((err) => {
    console.error(`📞 Voice: Registration SMS failed for ${From}:`, err.message);
  });
  updateSession(CallSid, { state: "demo_offered" });
  return greetingTwiml({ caller: null });
}

async function startCallRecording(callSid: string, baseUrl?: string): Promise<string | null> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    console.log(`📞 Voice: Twilio credentials not set — skipping recording for ${callSid}`);
    return null;
  }

  const callbackBase = baseUrl || process.env.APP_URL || appConfig.url;
  const recordingStatusCallback = `${callbackBase}/api/voice/twilio/recording`;
  console.log(`📞 Voice: Recording callback URL: ${recordingStatusCallback}`);

  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls/${callSid}/Recordings.json`,
    {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        RecordingStatusCallback: recordingStatusCallback,
        RecordingStatusCallbackEvent: "completed",
        RecordingChannels: "dual",
      }).toString(),
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Twilio recording API error: ${response.status} ${errorText}`);
  }

  const data = await response.json();
  const recordingSid = data.sid || null;
  console.log(`📞 Voice: Recording started for call ${callSid} (RecordingSid: ${recordingSid})`);
  return recordingSid;
}

async function stopAndDeleteRecording(callSid: string, recordingSid: string): Promise<void> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) return;

  try {
    await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls/${callSid}/Recordings/${recordingSid}.json`,
      {
        method: "POST",
        headers: {
          Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ Status: "stopped" }).toString(),
      }
    );
    console.log(`📞 Voice: Stopped recording ${recordingSid} for call ${callSid}`);

    await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Recordings/${recordingSid}.json`,
      {
        method: "DELETE",
        headers: {
          Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
        },
      }
    );
    console.log(`📞 Voice: Deleted rejected recording ${recordingSid} for call ${callSid}`);
  } catch (error: any) {
    console.error(`📞 Voice: Failed to stop/delete recording ${recordingSid}:`, error.message);
  }
}

async function sendRegistrationSms(phone: string): Promise<void> {
  try {
    if (!phone || phone.length < 10) return;
    const message = `${appConfig.name}: We couldn't find your phone number in our records. Please register your account here: ${appConfig.url}/register\n\nOnce registered, add your phone number to your profile so we can identify you on future calls.`;
    await smsService.send(phone, message);
    console.log(`📞 Voice: Registration SMS sent to ${phone}`);
  } catch (error: any) {
    console.error(`📞 Voice: Registration SMS error for ${phone}:`, error.message);
  }
}

export async function handleProcess(body: TwilioWebhookBody, baseUrl?: string): Promise<string> {
  const { CallSid, SpeechResult, Confidence, Digits } = body;
  const session = getSession(CallSid);

  if (!session) {
    console.error(`📞 Voice: No session for ${CallSid}`);
    return errorTwiml(undefined, "en");
  }

  const lang = session.language;
  if (baseUrl) updateSession(CallSid, { baseUrl });

  if (!session.recordingStarted) {
    updateSession(CallSid, { recordingStarted: true });
    const callbackBase = session.baseUrl || baseUrl;
    try {
      const recSid = await startCallRecording(CallSid, callbackBase);
      if (recSid) {
        updateSession(CallSid, { currentRecordingSid: recSid });
      }
    } catch (err: any) {
      console.error(`📞 Voice: Failed to start recording for ${CallSid}:`, err.message);
    }
  }

  if (Digits === "1") {
    console.log(`📞 Voice: Caller pressed 1 to skip greeting for ${CallSid}`);
    updateSession(CallSid, { state: "gathering" });
    return listeningTwiml(lang);
  }

  if (!SpeechResult) {
    console.log(`📞 Voice: No speech detected for ${CallSid}`);
    return couldNotUnderstandTwiml(lang);
  }

  console.log(`📞 Voice: Transcript for ${CallSid}: "${SpeechResult}" (confidence: ${Confidence})`);
  updateSession(CallSid, { transcript: SpeechResult, state: "extracting" });

  try {
    const extracted = await extractActivity(SpeechResult, lang);
    console.log(`📞 Voice: Extracted for ${CallSid}:`, JSON.stringify(extracted));

    if (extracted.confidence < 0.3 || (!extracted.type && !extracted.hours && !extracted.description)) {
      updateSession(CallSid, { state: "gathering" });
      return couldNotUnderstandTwiml(lang);
    }

    updateSession(CallSid, { extracted, state: "confirming" });
    const summary = formatActivitySummary(extracted, lang);
    return confirmationTwiml(summary, lang);
  } catch (error: any) {
    console.error(`📞 Voice: Extraction error for ${CallSid}:`, error.message);
    return errorTwiml(undefined, lang);
  }
}

export async function handleConfirm(body: TwilioWebhookBody): Promise<string> {
  const { CallSid, SpeechResult } = body;
  const session = getSession(CallSid);

  if (!session || !session.extracted) {
    return errorTwiml();
  }

  const lang = session.language;
  const lc = getVoiceLanguageConfig(lang);
  const p = lc.prompts;

  const response = (SpeechResult || "").toLowerCase().trim();

  const yesPatterns: Record<string, RegExp> = {
    en: /^(yes|yeah|yep|correct|right|that's right|save|confirm|sure|uh huh)/,
    es: /^(sí|si|correcto|exacto|bien|guardar|confirmar|claro)/,
    zh: /^(是|对|正确|好|保存|确认|没错)/,
    vi: /^(có|đúng|vâng|lưu|xác nhận|đúng rồi)/,
  };
  const noPatterns: Record<string, RegExp> = {
    en: /^(no|nope|wrong|incorrect|not right|try again|redo)/,
    es: /^(no|incorrecto|mal|equivocado|otra vez|repetir)/,
    zh: /^(不|错|不对|不正确|重试|再试)/,
    vi: /^(không|sai|không đúng|thử lại)/,
  };

  const yesRegex = yesPatterns[lang] || yesPatterns.en;
  const noRegex = noPatterns[lang] || noPatterns.en;
  const isYes = yesRegex.test(response) || /^(yes|yeah|yep|correct|save|confirm)/.test(response);
  const isNo = noRegex.test(response) || /^(no|nope|wrong|incorrect)/.test(response);

  if (isYes) {
    updateSession(CallSid, { state: "saving", activityConfirmed: true });
    try {
      const saveResult = await saveVoiceActivity({
        callSid: CallSid,
        callerPhone: session.from,
        transcript: session.transcript || "",
        extractedData: session.extracted,
        enrolleeUserId: session.enrolleeUserId,
      });
      updateSession(CallSid, { state: "complete" });
      console.log(`📞 Voice: Activity saved for ${CallSid}`);

      sendFollowUpSms(session.from, session.extracted, saveResult.mainActivityId, session.enrolleeUserId, lang).catch((err) => {
        console.error(`📞 Voice: SMS follow-up failed for ${CallSid}:`, err.message);
      });

      return savedTwiml(lang);
    } catch (error: any) {
      console.error(`📞 Voice: Save error for ${CallSid}:`, error.message);
      return errorTwiml(p.saveError, lang);
    }
  }

  if (isNo) {
    session.confirmationAttempts++;
    if (session.confirmationAttempts >= VOICE_CONFIG.maxConfirmationAttempts) {
      return errorTwiml(p.maxAttemptsError, lang);
    }

    if (session.currentRecordingSid) {
      const rejectedRecSid = session.currentRecordingSid;
      try {
        await stopAndDeleteRecording(CallSid, rejectedRecSid);
      } catch (err: any) {
        console.error(`📞 Voice: Failed to clean up rejected recording:`, err.message);
      }
    }

    let newRecSid: string | null = null;
    try {
      const callbackBase = session.baseUrl;
      newRecSid = await startCallRecording(CallSid, callbackBase || undefined);
    } catch (err: any) {
      console.error(`📞 Voice: Failed to start retry recording for ${CallSid}:`, err.message);
    }

    updateSession(CallSid, {
      state: "gathering",
      transcript: null,
      extracted: null,
      recordingStarted: newRecSid ? true : false,
      currentRecordingSid: newRecSid,
      activityConfirmed: false,
    });
    return retryTwiml(lang);
  }

  return confirmationTwiml(formatActivitySummary(session.extracted, lang) + p.confirmAppend, lang);
}

export async function handleMenu(body: TwilioWebhookBody): Promise<string> {
  const { CallSid, Digits } = body;
  const session = getSession(CallSid);

  if (!session) {
    return errorTwiml(undefined, "en");
  }

  const lang = session.language;

  if (Digits === "1") {
    updateSession(CallSid, { state: "gathering" });
    return listeningTwiml(lang);
  }

  if (Digits === "2" && session.exemptionMessages.length > 0) {
    updateSession(CallSid, {
      state: "reading_exemption_messages",
      currentMessageType: "exemption",
      messageIndex: 0,
    });
    const msg = session.exemptionMessages[0];
    markMessageAsRead(msg.parentType, msg.noteId, session.enrolleeUserId!).catch(() => {});
    const translatedText = await translateMessageText(msg.noteText, lang);
    return readMessageTwiml(
      translatedText,
      msg.authorUsername,
      1,
      session.exemptionMessages.length,
      lang
    );
  }

  if (Digits === "3" && session.redeterminationMessages.length > 0) {
    updateSession(CallSid, {
      state: "reading_redet_messages",
      currentMessageType: "redetermination",
      messageIndex: 0,
    });
    const msg = session.redeterminationMessages[0];
    markMessageAsRead(msg.parentType, msg.noteId, session.enrolleeUserId!).catch(() => {});
    const translatedText = await translateMessageText(msg.noteText, lang);
    return readMessageTwiml(
      translatedText,
      msg.authorUsername,
      1,
      session.redeterminationMessages.length,
      lang
    );
  }

  return menuTwiml(
    session.exemptionMessages.length,
    session.redeterminationMessages.length,
    lang
  );
}

export async function handleMessageReply(body: TwilioWebhookBody): Promise<string> {
  const { CallSid, SpeechResult } = body;
  const session = getSession(CallSid);

  if (!session) {
    return errorTwiml(undefined, "en");
  }

  const lang = session.language;
  const lc = getVoiceLanguageConfig(lang);
  const response = (SpeechResult || "").toLowerCase().trim();

  const yesPatterns: Record<string, RegExp> = {
    en: /^(yes|yeah|yep|correct|sure|reply|respond)/,
    es: /^(sí|si|claro|responder|contestar)/,
    zh: /^(是|对|好|回复|回答)/,
    vi: /^(có|đúng|vâng|trả lời)/,
  };
  const noPatterns: Record<string, RegExp> = {
    en: /^(no|nope|skip|next|continue)/,
    es: /^(no|saltar|siguiente|continuar)/,
    zh: /^(不|跳过|下一个|继续)/,
    vi: /^(không|bỏ qua|tiếp|tiếp tục)/,
  };

  const yesRegex = yesPatterns[lang] || yesPatterns.en;
  const noRegex = noPatterns[lang] || noPatterns.en;
  const isYes = yesRegex.test(response) || /^(yes|yeah|yep|sure|reply)/.test(response);
  const isNo = noRegex.test(response) || /^(no|nope|skip|next|continue)/.test(response);

  if (isYes) {
    updateSession(CallSid, { state: "awaiting_reply" });
    return captureReplyTwiml(lang);
  }

  if (isNo) {
    return await advanceToNextMessage(session, CallSid);
  }

  const msgs = session.currentMessageType === "exemption"
    ? session.exemptionMessages
    : session.redeterminationMessages;
  const currentMsg = msgs[session.messageIndex];
  if (currentMsg) {
    const translatedText = await translateMessageText(currentMsg.noteText, lang);
    return readMessageTwiml(
      translatedText,
      currentMsg.authorUsername,
      session.messageIndex + 1,
      msgs.length,
      lang
    );
  }

  return await advanceToNextMessage(session, CallSid);
}

export async function handleMessageReplyConfirm(body: TwilioWebhookBody): Promise<string> {
  const { CallSid, SpeechResult } = body;
  const session = getSession(CallSid);

  if (!session || !session.enrolleeUserId) {
    return errorTwiml(undefined, "en");
  }

  const lang = session.language;

  if (!SpeechResult) {
    return await advanceToNextMessage(session, CallSid);
  }

  updateSession(CallSid, { state: "confirming_reply", pendingReply: SpeechResult });
  return confirmReplyTwiml(SpeechResult, lang);
}

export async function handleMessageReplySave(body: TwilioWebhookBody): Promise<string> {
  const { CallSid, SpeechResult } = body;
  const session = getSession(CallSid);

  if (!session || !session.enrolleeUserId) {
    return errorTwiml(undefined, "en");
  }

  const lang = session.language;
  const lc = getVoiceLanguageConfig(lang);
  const response = (SpeechResult || "").toLowerCase().trim();

  const yesPatterns: Record<string, RegExp> = {
    en: /^(yes|yeah|yep|correct|sure|send)/,
    es: /^(sí|si|claro|enviar)/,
    zh: /^(是|对|好|发送)/,
    vi: /^(có|đúng|vâng|gửi)/,
  };
  const noPatterns: Record<string, RegExp> = {
    en: /^(no|nope|try|again|redo)/,
    es: /^(no|intentar|otra vez)/,
    zh: /^(不|重试|再来)/,
    vi: /^(không|thử lại)/,
  };

  const yesRegex = yesPatterns[lang] || yesPatterns.en;
  const noRegex = noPatterns[lang] || noPatterns.en;
  const isYes = yesRegex.test(response) || /^(yes|yeah|yep|sure|send)/.test(response);
  const isNo = noRegex.test(response) || /^(no|nope|try|again|redo)/.test(response);

  if (isNo) {
    updateSession(CallSid, { state: "awaiting_reply", pendingReply: null });
    return captureReplyTwiml(lang);
  }

  if (!isYes && !isNo) {
    if (session.pendingReply) {
      return confirmReplyTwiml(session.pendingReply, lang);
    }
    return captureReplyTwiml(lang);
  }

  const msgs = session.currentMessageType === "exemption"
    ? session.exemptionMessages
    : session.redeterminationMessages;
  const currentMsg = msgs[session.messageIndex];
  const replyText = session.pendingReply;

  if (!currentMsg || !replyText) {
    return await advanceToNextMessage(session, CallSid);
  }

  await saveVoiceMessageReply(
    currentMsg.parentType,
    currentMsg.parentId,
    session.enrolleeUserId,
    replyText
  );

  console.log(`📞 Voice: Reply saved for ${currentMsg.parentType} ${currentMsg.parentId} from ${CallSid}: "${replyText}"`);

  updateSession(CallSid, { pendingReply: null });
  const hasMore = session.messageIndex + 1 < msgs.length;
  return replySavedTwiml(hasMore, lang);
}

export async function handleMessageNext(body: TwilioWebhookBody): Promise<string> {
  const { CallSid, Digits } = body;
  const session = getSession(CallSid);

  if (!session) {
    return errorTwiml(undefined, "en");
  }

  if (Digits === "9") {
    return returnToMenu(session, CallSid);
  }

  if (Digits === "1") {
    return await advanceToNextMessage(session, CallSid);
  }

  return await advanceToNextMessage(session, CallSid);
}

export async function handleMenuReturn(body: TwilioWebhookBody): Promise<string> {
  const { CallSid } = body;
  const session = getSession(CallSid);

  if (!session) {
    return errorTwiml(undefined, "en");
  }

  return returnToMenu(session, CallSid);
}

function returnToMenu(session: any, callSid: string): string {
  const lang = session.language;
  const updatedExemptions = session.currentMessageType === "exemption"
    ? session.exemptionMessages.slice(session.messageIndex + 1)
    : session.exemptionMessages;
  const updatedRedeterminations = session.currentMessageType === "redetermination"
    ? session.redeterminationMessages.slice(session.messageIndex + 1)
    : session.redeterminationMessages;

  updateSession(callSid, {
    state: "menu",
    currentMessageType: null,
    messageIndex: 0,
    exemptionMessages: updatedExemptions,
    redeterminationMessages: updatedRedeterminations,
  });

  const remainingExemptions = updatedExemptions.length;
  const remainingRedeterminations = updatedRedeterminations.length;

  if (remainingExemptions === 0 && remainingRedeterminations === 0) {
    updateSession(callSid, { state: "gathering" });
    return listeningTwiml(lang);
  }

  return menuTwiml(remainingExemptions, remainingRedeterminations, lang);
}

async function advanceToNextMessage(session: any, callSid: string): Promise<string> {
  const lang = session.language;
  const msgs = session.currentMessageType === "exemption"
    ? session.exemptionMessages
    : session.redeterminationMessages;
  const nextIndex = session.messageIndex + 1;

  if (nextIndex >= msgs.length) {
    return returnToMenu(session, callSid);
  }

  updateSession(callSid, { messageIndex: nextIndex });
  const msg = msgs[nextIndex];
  markMessageAsRead(msg.parentType, msg.noteId, session.enrolleeUserId!).catch(() => {});

  const translatedText = await translateMessageText(msg.noteText, lang);
  return readMessageTwiml(
    translatedText,
    msg.authorUsername,
    nextIndex + 1,
    msgs.length,
    lang
  );
}

async function sendFollowUpSms(phone: string, extracted: ExtractedActivity, mainActivityId: string | null, enrolleeUserId: string | null, lang: string = "en"): Promise<void> {
  try {
    if (!phone || phone.length < 10) {
      console.log(`📞 Voice: Skipping SMS follow-up — invalid phone: ${phone}`);
      return;
    }

    const lc = getVoiceLanguageConfig(lang);
    const p = lc.prompts;

    const typeName = extracted.type ? (p.typeLabels[extracted.type] || extracted.type) : (lang === "en" ? "Activity" : p.typeLabels["employment"] || "Activity");
    const summaryParts: string[] = [];
    if (extracted.hours) summaryParts.push(`${extracted.hours} ${lang === "en" ? "hrs" : p.hours}`);
    summaryParts.push(typeName);
    if (extracted.description) summaryParts.push(`- ${extracted.description}`);
    const datePart = extracted.startDate
      ? (extracted.endDate && extracted.endDate !== extracted.startDate
        ? ` ${p.on} ${extracted.startDate} ${p.to} ${extracted.endDate}`
        : ` ${p.on} ${extracted.startDate}`)
      : "";
    const activitySummary = summaryParts.join(" ") + datePart;

    const parts: string[] = [p.smsLogged(activitySummary)];

    if (mainActivityId && enrolleeUserId) {
      parts.push(p.smsAttachPrompt);
      registerPendingAttachment(phone, mainActivityId, enrolleeUserId, activitySummary);
    }

    parts.push(p.smsReviewLink);

    const message = parts.join("\n");
    await smsService.send(phone, message);
    console.log(`📞 Voice: Follow-up SMS sent to ${phone} (lang: ${lang})`);
  } catch (error: any) {
    console.error(`📞 Voice: SMS follow-up error for ${phone}:`, error.message);
  }
}

export async function handleDemoOffer(body: TwilioWebhookBody): Promise<string> {
  const { CallSid, SpeechResult } = body;
  const session = getSession(CallSid);
  const lang = session?.language || "en";

  const response = (SpeechResult || "").toLowerCase().trim();
  console.log(`📞 Voice: Demo offer response for ${CallSid}: "${response}"`);

  const yesPatterns: Record<string, RegExp> = {
    en: /^(yes|yeah|yep|sure|okay|ok|try|demo)/,
    es: /^(sí|si|claro|bueno|ok|probar|demo)/,
    zh: /^(是|好|可以|试|演示)/,
    vi: /^(có|vâng|được|thử|demo)/,
  };

  const yesRegex = yesPatterns[lang] || yesPatterns.en;
  const isYes = yesRegex.test(response) || /^(yes|yeah|yep|sure|okay|ok|try|demo)/.test(response);

  if (isYes) {
    updateSession(CallSid, { state: "demo_listening" });
    console.log(`📞 Voice: Demo mode started for ${CallSid}`);
    return demoExampleTwiml(lang);
  }

  return demoGoodbyeTwiml(lang);
}

export async function handleDemoProcess(body: TwilioWebhookBody): Promise<string> {
  const { CallSid, SpeechResult, Confidence } = body;
  const session = getSession(CallSid);

  if (!session) {
    return errorTwiml(undefined, "en");
  }

  const lang = session.language;

  if (!SpeechResult) {
    console.log(`📞 Voice: No speech in demo for ${CallSid}`);
    return demoRetryTwiml(lang);
  }

  console.log(`📞 Voice: Demo transcript for ${CallSid}: "${SpeechResult}" (confidence: ${Confidence})`);
  updateSession(CallSid, { transcript: SpeechResult, state: "demo_extracting" });

  try {
    const extracted = await extractActivity(SpeechResult, lang);
    console.log(`📞 Voice: Demo extracted for ${CallSid}:`, JSON.stringify(extracted));

    if (extracted.confidence < 0.3 || (!extracted.type && !extracted.hours && !extracted.description)) {
      updateSession(CallSid, { state: "demo_listening" });
      return demoRetryTwiml(lang);
    }

    updateSession(CallSid, { extracted, state: "demo_confirming" });
    const summary = formatActivitySummary(extracted, lang);
    return demoConfirmationTwiml(summary, lang);
  } catch (error: any) {
    console.error(`📞 Voice: Demo extraction error for ${CallSid}:`, error.message);
    return errorTwiml(undefined, lang);
  }
}

export async function handleDemoConfirm(body: TwilioWebhookBody): Promise<string> {
  const { CallSid, SpeechResult } = body;
  const session = getSession(CallSid);

  if (!session || !session.extracted) {
    return errorTwiml();
  }

  const lang = session.language;
  const response = (SpeechResult || "").toLowerCase().trim();

  const yesPatterns: Record<string, RegExp> = {
    en: /^(yes|yeah|yep|correct|right|that's right|sure)/,
    es: /^(sí|si|correcto|exacto|bien|claro)/,
    zh: /^(是|对|正确|好|没错)/,
    vi: /^(có|đúng|vâng|đúng rồi)/,
  };
  const noPatterns: Record<string, RegExp> = {
    en: /^(no|nope|wrong|incorrect|not right|try again)/,
    es: /^(no|incorrecto|mal|equivocado|otra vez)/,
    zh: /^(不|错|不对|不正确|重试)/,
    vi: /^(không|sai|không đúng|thử lại)/,
  };

  const yesRegex = yesPatterns[lang] || yesPatterns.en;
  const noRegex = noPatterns[lang] || noPatterns.en;
  const isYes = yesRegex.test(response) || /^(yes|yeah|yep|correct)/.test(response);
  const isNo = noRegex.test(response) || /^(no|nope|wrong|incorrect)/.test(response);

  if (isYes) {
    console.log(`📞 Voice: Demo confirmed for ${CallSid} — sending SMS summary`);
    sendDemoResultSms(session.from, session.extracted, lang).catch((err) => {
      console.error(`📞 Voice: Demo SMS failed for ${CallSid}:`, err.message);
    });
    updateSession(CallSid, { state: "complete" });
    return demoConfirmedTwiml(lang);
  }

  if (isNo) {
    updateSession(CallSid, {
      state: "demo_listening",
      transcript: null,
      extracted: null,
    });
    return demoRetryTwiml(lang);
  }

  const summary = formatActivitySummary(session.extracted, lang);
  const lc = getVoiceLanguageConfig(lang);
  return demoConfirmationTwiml(summary + lc.prompts.confirmAppend, lang);
}

async function sendDemoResultSms(phone: string, extracted: ExtractedActivity, lang: string): Promise<void> {
  try {
    if (!phone || phone.length < 10) return;
    const lc = getVoiceLanguageConfig(lang);
    const summary = formatActivitySummary(extracted, lang);
    const message = lc.prompts.smsDemoResult(summary);
    await smsService.send(phone, message);
    console.log(`📞 Voice: Demo result SMS sent to ${phone}`);
  } catch (error: any) {
    console.error(`📞 Voice: Demo result SMS error for ${phone}:`, error.message);
  }
}

export function handleStillThere(body: TwilioWebhookBody): string {
  const { CallSid } = body;
  const session = getSession(CallSid);
  const lang = session?.language || "en";
  console.log(`📞 Voice: Still-there check for ${CallSid} (state: ${session?.state || "unknown"})`);
  return stillThereTwiml(lang);
}

export async function handleStillThereResponse(body: TwilioWebhookBody): Promise<string> {
  const { CallSid, SpeechResult, Digits } = body;
  const session = getSession(CallSid);

  if (!session) {
    console.log(`📞 Voice: No session for still-there response ${CallSid}`);
    return errorTwiml(undefined, "en");
  }

  const lang = session.language;
  console.log(`📞 Voice: Still-there response for ${CallSid} — speech: "${SpeechResult || ""}", digits: "${Digits || ""}", state: ${session.state}`);

  switch (session.state) {
    case "menu":
      return menuTwiml(
        session.exemptionMessages.length,
        session.redeterminationMessages.length,
        lang
      );

    case "confirming":
      if (session.extracted) {
        const summary = formatActivitySummary(session.extracted, lang);
        return confirmationTwiml(summary, lang);
      }
      return listeningTwiml(lang);

    case "reading_exemption_messages":
    case "reading_redet_messages": {
      const msgs = session.currentMessageType === "exemption"
        ? session.exemptionMessages
        : session.redeterminationMessages;
      const idx = session.messageIndex;
      if (msgs && idx < msgs.length) {
        const msg = msgs[idx];
        const translatedText = await translateMessageText(msg.noteText, lang);
        return readMessageTwiml(translatedText, msg.authorUsername, idx + 1, msgs.length, lang);
      }
      return listeningTwiml(lang);
    }

    case "awaiting_reply":
      return captureReplyTwiml(lang);

    case "confirming_reply":
      if (session.pendingReply) {
        return confirmReplyTwiml(session.pendingReply, lang);
      }
      return captureReplyTwiml(lang);

    case "demo_offered":
      return demoExampleTwiml(lang);

    case "demo_listening":
    case "demo_extracting":
      return demoListeningTwiml(lang);

    case "demo_confirming":
      if (session.extracted) {
        const demoSummary = formatActivitySummary(session.extracted, lang);
        return demoConfirmationTwiml(demoSummary, lang);
      }
      return demoListeningTwiml(lang);

    case "greeting":
    case "gathering":
    default:
      return listeningTwiml(lang);
  }
}

export async function handleRecordingCallback(body: TwilioWebhookBody): Promise<void> {
  const { CallSid, RecordingUrl, RecordingSid, RecordingDuration } = body;
  console.log(`📞 Voice: Recording callback for ${CallSid}: ${RecordingSid} (${RecordingDuration}s)`);

  if (!RecordingUrl || !CallSid) return;

  const session = getSession(CallSid);
  if (session && !session.activityConfirmed) {
    console.log(`📞 Voice: Skipping recording for ${CallSid} — activity was not confirmed`);
    return;
  }

  if (session?.currentRecordingSid && RecordingSid && session.currentRecordingSid !== RecordingSid) {
    console.log(`📞 Voice: Ignoring stale recording ${RecordingSid} for ${CallSid} (expected ${session.currentRecordingSid})`);
    return;
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!accountSid || !authToken) {
    console.error(`📞 Voice: Twilio credentials not set — cannot download recording for ${CallSid}`);
    return;
  }

  try {
    const mp3Url = `${RecordingUrl}.mp3`;
    console.log(`📞 Voice: Downloading recording from Twilio: ${mp3Url}`);

    const response = await fetch(mp3Url, {
      headers: {
        Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
      },
    });

    if (!response.ok) {
      throw new Error(`Twilio download failed: ${response.status} ${response.statusText}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    console.log(`📞 Voice: Downloaded recording (${buffer.length} bytes) for ${CallSid}`);

    const s3Service = getAWSStorageService();
    if (!s3Service) {
      console.error(`📞 Voice: AWS S3 not configured — storing Twilio URL as fallback for ${CallSid}`);
      await updateVoiceActivityRecording(CallSid, mp3Url, RecordingSid || null, RecordingDuration ? parseInt(RecordingDuration) : null);
      return;
    }

    const s3Key = `voice-recordings/${CallSid}/${uuidv4()}.mp3`;
    const uploadResult = await s3Service.uploadFile(buffer, "audio/mpeg", s3Key);

    if (!uploadResult.success) {
      throw new Error(`S3 upload failed: ${uploadResult.error}`);
    }

    const s3RecordingUrl = `s3://${s3Key}`;
    await updateVoiceActivityRecording(CallSid, s3RecordingUrl, RecordingSid || null, RecordingDuration ? parseInt(RecordingDuration) : null);
    console.log(`📞 Voice: Recording uploaded to S3 and saved for call ${CallSid}: ${s3Key}`);
  } catch (error: any) {
    console.error(`📞 Voice: Failed to process recording for ${CallSid}:`, error.message);
  }
}

export async function handleStatusCallback(body: TwilioWebhookBody): Promise<void> {
  const { CallSid, CallStatus } = body;
  console.log(`📞 Voice: Status callback for ${CallSid}: ${CallStatus}`);
}
