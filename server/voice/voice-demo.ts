import twilio from "twilio";
import { appConfig } from '../config/app-config';

const accountSid = process.env.TWILIO_ACCOUNT_SID!;
const authToken = process.env.TWILIO_AUTH_TOKEN!;
const fromNumber = process.env.TWILIO_PHONE_NUMBER!;
const toNumber = process.env.TWILIO_TEST_NUMBER || "+15551234567";

const client = twilio(accountSid, authToken);

const sampleText = `Hi, this is ${appConfig.name}. I'm here to help you log your work activities and check your compliance status. What activity would you like to report today?`;

const voices = [
  { name: "Google Neural Female", voice: "Google.en-US-Neural2-F", language: "en-US" },
  { name: "Google Neural Male", voice: "Google.en-US-Neural2-D", language: "en-US" },
  { name: "Amazon Polly Joanna", voice: "Polly.Joanna-Neural", language: "en-US" },
];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function makeCall(voiceConfig: typeof voices[0], callNumber: number) {
  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Pause length="1"/>
  <Say voice="${voiceConfig.voice}" language="${voiceConfig.language}">This is voice sample ${callNumber}. ${voiceConfig.name}.</Say>
  <Pause length="1"/>
  <Say voice="${voiceConfig.voice}" language="${voiceConfig.language}">${sampleText}</Say>
  <Pause length="2"/>
  <Say voice="${voiceConfig.voice}" language="${voiceConfig.language}">That was sample ${callNumber}, ${voiceConfig.name}. Goodbye!</Say>
</Response>`;

  console.log(`📞 Call ${callNumber}: Dialing with ${voiceConfig.name}...`);

  const call = await client.calls.create({
    twiml,
    to: toNumber,
    from: fromNumber,
  });

  console.log(`✅ Call ${callNumber} initiated: SID ${call.sid}`);
  return call;
}

async function run() {
  console.log("🎙️ Voice Demo - Making 3 test calls to " + toNumber);
  console.log("Each call will use a different voice saying the same greeting.\n");

  for (let i = 0; i < voices.length; i++) {
    await makeCall(voices[i], i + 1);
    if (i < voices.length - 1) {
      console.log(`⏳ Waiting 30 seconds before next call...\n`);
      await sleep(30000);
    }
  }

  console.log("\n🎙️ All 3 demo calls sent! Listen and pick your favorite voice.");
}

run().catch((err) => {
  console.error("❌ Error:", err.message);
  process.exit(1);
});
