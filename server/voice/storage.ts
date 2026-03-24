import { db } from "../db";
import { sql } from "drizzle-orm";
import { ExtractedActivity } from "./types";
import { splitMultiMonthActivity } from "../activity-utils";

interface SaveVoiceActivityParams {
  callSid: string;
  callerPhone: string;
  transcript: string;
  extractedData: ExtractedActivity;
  enrolleeUserId: string | null;
}

export interface SaveVoiceActivityResult {
  voiceActivityId: string;
  mainActivityId: string | null;
}

export async function saveVoiceActivity(params: SaveVoiceActivityParams): Promise<SaveVoiceActivityResult> {
  const { callSid, callerPhone, transcript, extractedData, enrolleeUserId } = params;

  const result = await db.execute(sql`
    INSERT INTO voice_activities (
      call_sid, caller_phone, transcript, 
      activity_type, description, hours, activity_start_date, activity_end_date,
      organization_name, confidence, enrollee_user_id, status
    ) VALUES (
      ${callSid}, ${callerPhone}, ${transcript},
      ${extractedData.type}, ${extractedData.description}, ${extractedData.hours}, 
      ${extractedData.startDate ? extractedData.startDate : null}::date,
      ${extractedData.endDate ? extractedData.endDate : null}::date,
      ${extractedData.organizationName}, ${extractedData.confidence},
      ${enrolleeUserId}, 'confirmed'
    )
    RETURNING id
  `);

  const voiceActivityId = (result as any).rows?.[0]?.id || (result as any)[0]?.id;
  console.log(`📞 Voice: Saved voice activity ${voiceActivityId} for call ${callSid}`);

  let mainActivityId: string | null = null;
  if (enrolleeUserId && extractedData.type) {
    try {
      mainActivityId = await insertMainActivity(enrolleeUserId, extractedData, callSid);
    } catch (error: any) {
      console.error(`📞 Voice: Failed to create main activity record for ${callSid}:`, error.message);
    }
  }

  return { voiceActivityId, mainActivityId };
}

function formatDateForSql(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function insertMainActivity(
  userId: string,
  extracted: ExtractedActivity,
  callSid: string
): Promise<string | null> {
  const description = extracted.description || "Voice-logged activity";
  const hours = extracted.hours || 0;
  const startDateStr = extracted.startDate || new Date().toISOString().split("T")[0];
  const endDateStr = extracted.endDate || startDateStr;

  const [sY, sM, sD] = startDateStr.split("-").map(Number);
  const startDate = new Date(sY, sM - 1, sD, 12, 0, 0);
  const [eY, eM, eD] = endDateStr.split("-").map(Number);
  const endDate = new Date(eY, eM - 1, eD, 12, 0, 0);

  const splits = splitMultiMonthActivity(startDate, endDate, hours);

  if (splits.length > 1) {
    console.log(`📞 Voice: Cross-month activity detected for ${callSid} — splitting into ${splits.length} records`);
  }

  let firstActivityId: string | null = null;

  for (let i = 0; i < splits.length; i++) {
    const chunk = splits[i];
    const chunkStart = formatDateForSql(chunk.startDate);
    const chunkEnd = chunk.endDate ? formatDateForSql(chunk.endDate) : chunkStart;

    const result = await db.execute(sql`
      INSERT INTO activities (
        user_id, type, description, hours, 
        activity_start_date, activity_end_date, 
        source, organization_name
      ) VALUES (
        ${userId}, 
        ${extracted.type}::activity_type, 
        ${description}, 
        ${chunk.hours},
        ${chunkStart}::timestamp, 
        ${chunkEnd}::timestamp,
        'voice',
        ${extracted.organizationName}
      )
      RETURNING id
    `);
    const activityId = (result as any).rows?.[0]?.id || (result as any)[0]?.id || null;
    console.log(`📞 Voice: Created main activity record ${activityId} for user ${userId} (source=voice, call=${callSid}, chunk ${i + 1}/${splits.length}, ${chunk.hours}hrs, ${chunkStart} to ${chunkEnd})`);

    if (i === 0) {
      firstActivityId = activityId;
    }
  }

  return firstActivityId;
}

export async function getVoiceActivitiesByPhone(phone: string): Promise<any[]> {
  const result = await db.execute(sql`
    SELECT * FROM voice_activities 
    WHERE caller_phone = ${phone} 
    ORDER BY created_at DESC 
    LIMIT 20
  `);
  return (result as any).rows || result;
}

export async function getVoiceActivityByCallSid(callSid: string): Promise<any | null> {
  const result = await db.execute(sql`
    SELECT * FROM voice_activities WHERE call_sid = ${callSid} LIMIT 1
  `);
  const rows = (result as any).rows || result;
  return rows[0] || null;
}

export async function updateVoiceActivityRecording(
  callSid: string,
  recordingUrl: string,
  recordingSid: string | null,
  recordingDuration: number | null
): Promise<void> {
  await db.execute(sql`
    UPDATE voice_activities 
    SET recording_url = ${recordingUrl},
        recording_sid = ${recordingSid},
        recording_duration = ${recordingDuration},
        updated_at = NOW()
    WHERE call_sid = ${callSid}
  `);

  const voiceActivity = await getVoiceActivityByCallSid(callSid);
  if (voiceActivity?.enrollee_user_id && voiceActivity?.description) {
    const s3KeyMatch = recordingUrl.match(/s3:\/\/(.+)/);
    const s3Key = s3KeyMatch ? s3KeyMatch[1] : (recordingUrl.startsWith('voice-recordings/') ? recordingUrl : null);
    
    if (s3Key) {
      const desc = voiceActivity.description;
      const updateResult = await db.execute(sql`
        UPDATE activities 
        SET recording_s3_key = ${s3Key}
        WHERE user_id = ${voiceActivity.enrollee_user_id}
          AND source = 'voice'
          AND description = ${desc}
          AND recording_s3_key IS NULL
      `);
      const updatedCount = (updateResult as any).rowCount || 0;
      console.log(`📞 Voice: Set recording_s3_key on ${updatedCount} main activity record(s) for call ${callSid}`);
    }
  }
}
