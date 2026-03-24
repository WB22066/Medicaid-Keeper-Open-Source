import { db } from "../db";
import { sql } from "drizzle-orm";

export async function saveVoiceMessageReply(
  parentType: "exemption" | "redetermination",
  parentId: string,
  enrolleeUserId: string,
  replyText: string
): Promise<boolean> {
  try {
    if (parentType === "exemption") {
      await db.execute(sql`
        INSERT INTO user_exemption_notes (exemption_id, author_user_id, author_type, note_text, is_internal)
        VALUES (${parentId}, ${enrolleeUserId}, 'enrollee', ${replyText}, false)
      `);
    } else {
      await db.execute(sql`
        INSERT INTO redetermination_review_notes (review_id, author_user_id, author_type, note_text, is_internal)
        VALUES (${parentId}, ${enrolleeUserId}, 'enrollee', ${replyText}, false)
      `);
    }
    console.log(`📞 Voice: Saved ${parentType} reply from ${enrolleeUserId} on ${parentId}`);
    return true;
  } catch (error: any) {
    console.error(`📞 Voice: Failed to save ${parentType} reply:`, error.message);
    return false;
  }
}

export async function markMessageAsRead(
  parentType: "exemption" | "redetermination",
  noteId: string,
  enrolleeUserId: string
): Promise<boolean> {
  try {
    if (parentType === "exemption") {
      await db.execute(sql`
        UPDATE user_exemption_notes 
        SET read_at = NOW(), read_by = ${enrolleeUserId}
        WHERE id = ${noteId} AND read_at IS NULL
      `);
    } else {
      await db.execute(sql`
        UPDATE redetermination_review_notes 
        SET read_at = NOW(), read_by = ${enrolleeUserId}
        WHERE id = ${noteId} AND read_at IS NULL
      `);
    }
    console.log(`📞 Voice: Marked ${parentType} note ${noteId} as read by ${enrolleeUserId}`);
    return true;
  } catch (error: any) {
    console.error(`📞 Voice: Failed to mark ${parentType} note as read:`, error.message);
    return false;
  }
}
