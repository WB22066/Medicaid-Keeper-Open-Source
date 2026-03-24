# Talk-to-Comply Roadmap

## Overview
Talk-to-Comply is a voice AI feature allowing Medicaid enrollees to call your configured `APP_PHONE_NUMBER` to report activities, check compliance status, hear case manager messages, and request exemptions via natural phone conversation.

## Phase 1: MVP ✅ COMPLETE
**Goal:** Minimum viable voice interaction — call in, speak an activity, AI extracts details, confirms, saves.

- Twilio voice webhook at `/api/voice/twilio`
- Google Neural Female voice (`Google.en-US-Neural2-F`) for natural speech
- Speech-to-text via Twilio `<Gather input="speech">`
- OpenAI GPT-4o-mini for NLU extraction (activity type, hours, dates, description)
- Multi-turn confirmation flow: AI reads back extracted data, caller confirms or corrects
- Date range parsing (start_date/end_date) with cross-month activity splitting
- Fully interruptible prompts throughout the call
- Save to `voice_activities` table and main `activities` table (source='voice')
- Per-activity call recording with RecordingSid tracking
- Confirmed activity's recording kept; rejected recordings deleted
- In-memory session management for multi-turn conversation

## Phase 2: Caller Context & Enrollee Lookup ✅ COMPLETE
**Goal:** Personalized experience for recognized callers; graceful handling of unknown callers.

- Caller identified by phone number (fuzzy match against enrollee cell numbers)
- Recognized callers greeted by name with compliance status (monthly hours or active exemption)
- Voice activities linked to existing user accounts
- Unrecognized callers informed, sent registration SMS, and offered demo mode
- Demo mode: try logging an activity (read-only, no database writes), hear it read back, confirm, receive SMS showing what would have been saved
- Demo states: demo_offered, demo_listening, demo_extracting, demo_confirming
- Demo routes: /demo-offer, /demo-process, /demo-confirm
- Demo error paths use demoRetryTwiml() to stay isolated from normal flow

## Phase 3: SMS Document Linking ✅ COMPLETE
**Goal:** Attach documentation to voice-logged activities via SMS.

- Follow-up SMS sent after voice activity confirmation
- ATTACH keyword support: enrollees reply ATTACH (case-insensitive) to send a photo or PDF
- ATTACH + media in same message processes immediately
- ATTACH alone enters awaiting-media mode; next media message attaches to the activity
- Pending attachment sessions tracked in-memory with 2-hour expiry
- Uses existing MMSProcessor/S3 infrastructure for file storage
- Voice activities can be edited and deleted by enrollees (source='voice')
- Automatic cleanup of corresponding voice_activities records

## Phase 4: Voice Messaging System ✅ COMPLETE
**Goal:** Case managers can reach enrollees through the voice channel.

- Recognized callers with unread messages get a dynamic DTMF menu
- Menu options: Press 1=log activity, Press 2=hear exemption messages, Press 3=hear redetermination messages
- Options with 0 unread messages are omitted; if no messages, skips straight to activity logging
- Messages read aloud with reply prompt (yes/no speech recognition)
- Replies saved as enrollee notes, originals marked as read
- Real-time message translation: case manager messages translated to caller's language via OpenAI GPT-4o-mini
- Language code normalization, in-memory translation cache (500 entries), 5-second timeout with English fallback
- Routes: /api/voice/twilio/menu, /message-reply, /message-reply-save, /message-next, /menu-return
- Implementation in voice/message-storage.ts for DB operations

## Phase 5: Exemption Requests via Voice
**Status:** Planned

- Caller can request exemptions by describing their situation
- AI classifies exemption type from spoken description
- Guided flow to collect required information
- Creates exemption request in system for case manager review

## Phase 6: Status Checks & Reminders
**Status:** Planned

- Caller can ask "Am I compliant this month?"
- System reads back hours logged, hours remaining, upcoming deadlines
- Proactive outbound reminder calls before compliance deadlines
- Integration with notification preferences (opt-in/out)

## Phase 7: Recording Archival — S3 Glacier Instant Retrieval
**Status:** Planned

- Monthly batch job archives recordings older than 90 days from Twilio to S3 Glacier Instant Retrieval
- Storage tier tracking: `twilio` → `glacier_instant` in `voice_recordings` table
- Millisecond retrieval for instant playback during audits/appeals
- Cost: ~$0.004/GB/month vs $0.023/GB for standard S3
- Twilio recordings deleted after confirmed archival to reduce per-minute storage costs

## Phase 8: Multi-Language Voice Support
**Status:** Planned

- Full support: Spanish, Chinese, Vietnamese (Twilio TTS available)
- Partial support: Tagalog (limited TTS)
- Not yet available: Haitian Creole
- Per-user or per-state voice/language configuration
- Voice preference stored in user profile or state configuration

## Phase 9: Provider Independence
**Status:** Planned

- Abstract telephony layer to support multiple providers
- Telnyx support (lower per-minute costs for high-volume states)
- SignalWire support (WebRTC option for browser-based calling)
- Provider selection per state configuration

## Phase 10: State-Admin AI Key Management
**Status:** Planned (Architecture Ready)

- State admins can provide their own OpenAI API keys
- Falls back to system credentials when state key not configured
- Leverages existing `state_ai_parsing_configs` infrastructure
- Per-state usage tracking and billing isolation

## Cost Estimates
- Twilio inbound call: ~$0.0085/min
- Google Neural voice surcharge: ~$0.004/1000 chars (fractions of a penny per call)
- Twilio recording storage: ~$0.0025/min/month
- OpenAI GPT-4o-mini: ~$0.00015/1K input tokens, ~$0.0006/1K output tokens
- **Typical 2-minute call: ~$0.02 total**
