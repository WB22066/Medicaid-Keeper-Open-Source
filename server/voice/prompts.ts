import { VOICE_CONFIG } from "./config";
import type { CallerInfo } from "./caller-lookup";
import { getVoiceLanguageConfig, type VoiceLanguageConfig } from "./voice-i18n";

function say(text: string, langConfig: VoiceLanguageConfig): string {
  return `<Say voice="${langConfig.twilioVoice}" language="${langConfig.twilioLanguage}">${text}</Say>`;
}

function gatherAttrs(langConfig: VoiceLanguageConfig, extras: string = ""): string {
  return `input="dtmf speech" timeout="${VOICE_CONFIG.gatherTimeout}" speechTimeout="auto" speechModel="${VOICE_CONFIG.speechModel}" language="${langConfig.speechLanguage}" ${extras}`.trim();
}

function speechGatherAttrs(langConfig: VoiceLanguageConfig, extras: string = ""): string {
  return `input="speech" timeout="${VOICE_CONFIG.gatherTimeout}" speechTimeout="auto" speechModel="${VOICE_CONFIG.speechModel}" language="${langConfig.speechLanguage}" ${extras}`.trim();
}

const STILL_THERE_REDIRECT = `<Redirect method="POST">/api/voice/twilio/still-there</Redirect>`;

export interface GreetingContext {
  caller: CallerInfo | null;
}

export function greetingTwiml(context: GreetingContext, lang?: string): string {
  const { caller } = context;

  if (!caller) {
    return unrecognizedCallerTwiml(lang);
  }

  const resolvedLang = lang || caller.preferredLanguage || "en";
  const lc = getVoiceLanguageConfig(resolvedLang);
  const p = lc.prompts;

  let statusPart = "";
  if (caller.activeExemption) {
    statusPart = p.statusExemption(caller.activeExemption.exemptionName);
  } else if (caller.monthlyHours > 0) {
    statusPart = p.statusHoursLogged(Math.round(caller.monthlyHours));
  } else {
    statusPart = p.statusNoHours;
  }

  const greeting = p.greetingWithStatus(caller.firstName, statusPart);

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Pause length="1"/>
  <Gather ${gatherAttrs(lc, `numDigits="1" action="/api/voice/twilio/process" method="POST"`)}>
    ${say(greeting, lc)}
    ${say(p.goAhead, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function unrecognizedCallerTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Pause length="1"/>
  ${say(p.unrecognizedCaller, lc)}
  <Gather ${speechGatherAttrs(lc, `action="/api/voice/twilio/demo-offer" method="POST"`)}>
    ${say(p.demoOffer, lc)}
  </Gather>
  ${say(p.didntHearGoodbye, lc)}
</Response>`;
}

export function demoExampleTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${speechGatherAttrs(lc, `action="/api/voice/twilio/demo-process" method="POST"`)}>
    ${say(p.demoExample, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function demoListeningTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${speechGatherAttrs(lc, `action="/api/voice/twilio/demo-process" method="POST"`)}>
    ${say(p.demoListening, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function demoConfirmationTwiml(summary: string, lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${say(p.heresWhatIHeard + " " + summary, lc)}
  <Gather ${speechGatherAttrs(lc, `action="/api/voice/twilio/demo-confirm" method="POST"`)}>
    ${say(p.confirmPrompt, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function demoConfirmedTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${say(p.demoConfirmed, lc)}
</Response>`;
}

export function demoRetryTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${speechGatherAttrs(lc, `action="/api/voice/twilio/demo-process" method="POST"`)}>
    ${say(p.demoRetry, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function demoGoodbyeTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${say(p.demoGoodbye, lc)}
</Response>`;
}

export function confirmationTwiml(summary: string, lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${say(p.heresWhatIHeard + " " + summary, lc)}
  <Gather ${speechGatherAttrs(lc, `action="/api/voice/twilio/confirm" method="POST"`)}>
    ${say(p.confirmPrompt, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function savedTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${say(p.activitySaved, lc)}
</Response>`;
}

export function listeningTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${speechGatherAttrs(lc, `action="/api/voice/twilio/process" method="POST"`)}>
    ${say(p.listeningPrompt, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function retryTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${gatherAttrs(lc, `numDigits="1" action="/api/voice/twilio/process" method="POST"`)}>
    ${say(p.retryPrompt, lc)}
    ${say(p.goAhead, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function errorTwiml(message?: string, lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  const msg = message || p.genericError;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${say(msg, lc)}
</Response>`;
}

export function couldNotUnderstandTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${gatherAttrs(lc, `numDigits="1" action="/api/voice/twilio/process" method="POST"`)}>
    ${say(p.couldNotUnderstand, lc)}
    ${say(p.goAhead, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function greetingWithMenuTwiml(
  context: GreetingContext,
  exemptionCount: number,
  redeterminationCount: number,
  lang?: string
): string {
  const { caller } = context;
  if (!caller) return unrecognizedCallerTwiml(lang);

  const resolvedLang = lang || caller.preferredLanguage || "en";
  const lc = getVoiceLanguageConfig(resolvedLang);
  const p = lc.prompts;

  const messageAlert = p.newMessageAlert(exemptionCount, redeterminationCount);

  let statusPart = "";
  if (caller.activeExemption) {
    statusPart = p.statusExemption(caller.activeExemption.exemptionName);
  } else if (caller.monthlyHours > 0) {
    statusPart = p.statusHoursLogged(Math.round(caller.monthlyHours));
  } else {
    statusPart = p.statusNoHours;
  }

  const menuOptions: string[] = [p.menuIntro, p.menuPress1Activity];
  if (exemptionCount > 0) {
    menuOptions.push(p.menuPress2Exemptions(exemptionCount));
  }
  if (redeterminationCount > 0) {
    menuOptions.push(p.menuPress3Redeterminations(redeterminationCount));
  }

  const menuText = menuOptions.join(" ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Pause length="1"/>
  <Gather ${gatherAttrs(lc, `numDigits="1" action="/api/voice/twilio/menu" method="POST"`)}>
    ${say(messageAlert ? `${p.helloName(caller.firstName)} ${messageAlert}` : p.helloName(caller.firstName), lc)}
    ${say(statusPart.trim(), lc)}
    ${say(menuText, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function menuTwiml(
  exemptionCount: number,
  redeterminationCount: number,
  lang?: string
): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;

  const options: string[] = [p.menuIntro, p.menuPress1Activity];

  if (exemptionCount > 0) {
    options.push(p.menuPress2Exemptions(exemptionCount));
  }
  if (redeterminationCount > 0) {
    options.push(p.menuPress3Redeterminations(redeterminationCount));
  }

  const speechText = options.join(" ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${gatherAttrs(lc, `numDigits="1" action="/api/voice/twilio/menu" method="POST"`)}>
    ${say(speechText, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function readMessageTwiml(
  messageText: string,
  authorName: string,
  messageNumber: number,
  totalMessages: number,
  lang?: string
): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;

  const intro = p.messageFrom(authorName);
  const fullText = `${intro} ${messageText}`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${speechGatherAttrs(lc, `action="/api/voice/twilio/message-reply" method="POST"`)}>
    ${say(fullText, lc)}
    ${say(p.messageReplyPrompt, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function captureReplyTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${speechGatherAttrs(lc, `action="/api/voice/twilio/message-reply-confirm" method="POST"`)}>
    ${say(p.goAhead, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function confirmReplyTwiml(replyText: string, lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${speechGatherAttrs(lc, `action="/api/voice/twilio/message-reply-save" method="POST"`)}>
    ${say(`${p.replyConfirmHeard} ${replyText}`, lc)}
    ${say(p.replyConfirmSend, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function replySavedTwiml(hasMore: boolean, lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;

  if (!hasMore) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${say(p.messageReplySaved + " " + p.noMoreMessages + " " + p.backToMenu, lc)}
  <Redirect method="POST">/api/voice/twilio/menu-return</Redirect>
</Response>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${gatherAttrs(lc, `numDigits="1" action="/api/voice/twilio/message-next" method="POST"`)}>
    ${say(p.messageReplySaved + " " + p.messageNextOrMenu, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function messageNavigationTwiml(hasMore: boolean, lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;

  if (!hasMore) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${say(p.noMoreMessages + " " + p.backToMenu, lc)}
  <Redirect method="POST">/api/voice/twilio/menu-return</Redirect>
</Response>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${gatherAttrs(lc, `numDigits="1" action="/api/voice/twilio/message-next" method="POST"`)}>
    ${say(p.messageNextOrMenu, lc)}
  </Gather>
  ${STILL_THERE_REDIRECT}
</Response>`;
}

export function stillThereTwiml(lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Gather ${gatherAttrs(lc, `action="/api/voice/twilio/still-there-response" method="POST"`)}>
    ${say(p.stillThere, lc)}
  </Gather>
  ${say(p.didntHearGoodbye, lc)}
</Response>`;
}

export function formatActivitySummary(activity: {
  type: string | null;
  description: string | null;
  hours: number | null;
  startDate: string | null;
  endDate: string | null;
  organizationName: string | null;
}, lang?: string): string {
  const lc = getVoiceLanguageConfig(lang || "en");
  const p = lc.prompts;
  const parts: string[] = [];

  if (activity.type) {
    parts.push(p.typeLabels[activity.type] || activity.type);
  }

  if (activity.description) {
    parts.push(activity.description);
  }

  if (activity.organizationName) {
    parts.push(p.at + " " + activity.organizationName);
  }

  if (activity.hours) {
    parts.push(activity.hours + " " + p.hours);
  }

  if (activity.startDate && activity.endDate && activity.startDate !== activity.endDate) {
    parts.push(p.from + " " + activity.startDate + " " + p.to + " " + activity.endDate);
  } else if (activity.startDate) {
    parts.push(p.on + " " + activity.startDate);
  }

  return parts.length > 0 ? parts.join(", ") + "." : p.unclearDetails;
}
