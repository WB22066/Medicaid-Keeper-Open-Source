import { db } from "../db";
import { sql } from "drizzle-orm";

export interface CallerExemption {
  exemptionName: string;
  status: string;
  expirationDate: string | null;
}

export interface UnreadMessage {
  noteId: string;
  parentId: string;
  parentType: "exemption" | "redetermination";
  noteText: string;
  authorUsername: string;
  createdAt: string;
}

export interface CallerInfo {
  userId: string;
  firstName: string;
  lastName: string;
  cellNumber: string;
  monthlyHours: number;
  activeExemption: CallerExemption | null;
  preferredLanguage: string;
  unreadExemptionMessages: UnreadMessage[];
  unreadRedeterminationMessages: UnreadMessage[];
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) {
    return digits.slice(1);
  }
  return digits;
}

export async function lookupCallerByPhone(callerPhone: string): Promise<CallerInfo | null> {
  const normalized = normalizePhone(callerPhone);

  if (normalized.length < 10) {
    console.log(`📞 Voice: Phone too short to match: ${callerPhone} → ${normalized}`);
    return null;
  }

  try {
    const result = await db.execute(sql`
      SELECT u.id, u.first_name, u.last_name, u.preferred_language, e.cell_number
      FROM users u
      JOIN enrollees e ON e.user_id = u.id
      WHERE e.cell_number IS NOT NULL 
        AND e.cell_number != ''
        AND REGEXP_REPLACE(
          CASE 
            WHEN LENGTH(REGEXP_REPLACE(e.cell_number, '[^0-9]', '', 'g')) = 11 
              AND REGEXP_REPLACE(e.cell_number, '[^0-9]', '', 'g') LIKE '1%'
            THEN SUBSTRING(REGEXP_REPLACE(e.cell_number, '[^0-9]', '', 'g') FROM 2)
            ELSE REGEXP_REPLACE(e.cell_number, '[^0-9]', '', 'g')
          END,
          '[^0-9]', '', 'g'
        ) = ${normalized}
      LIMIT 1
    `);

    const rows = (result as any).rows || result;
    if (!rows || rows.length === 0) {
      console.log(`📞 Voice: No enrollee match for phone ${callerPhone} (normalized: ${normalized})`);
      return null;
    }

    const row = rows[0];
    console.log(`📞 Voice: Matched caller ${callerPhone} to ${row.first_name} ${row.last_name} (${row.id})`);

    const [monthlyHours, activeExemption, unreadExemptionMessages, unreadRedeterminationMessages] = await Promise.all([
      getMonthlyHours(row.id),
      getActiveExemption(row.id),
      getUnreadExemptionMessages(row.id),
      getUnreadRedeterminationMessages(row.id),
    ]);

    return {
      userId: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      cellNumber: row.cell_number,
      preferredLanguage: row.preferred_language || "en",
      monthlyHours,
      activeExemption,
      unreadExemptionMessages,
      unreadRedeterminationMessages,
    };
  } catch (error: any) {
    console.error(`📞 Voice: Caller lookup error:`, error.message);
    return null;
  }
}

async function getMonthlyHours(userId: string): Promise<number> {
  try {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59).toISOString();

    const result = await db.execute(sql`
      SELECT COALESCE(SUM(CAST(hours AS numeric)), 0) as total_hours
      FROM activities
      WHERE user_id = ${userId}
        AND activity_start_date >= ${startOfMonth}::timestamp
        AND activity_start_date <= ${endOfMonth}::timestamp
    `);
    const rows = (result as any).rows || result;
    return parseFloat(rows[0]?.total_hours || "0");
  } catch (error: any) {
    console.error(`📞 Voice: Monthly hours lookup error:`, error.message);
    return 0;
  }
}

async function getActiveExemption(userId: string): Promise<CallerExemption | null> {
  try {
    const result = await db.execute(sql`
      SELECT me.exemption_name, ueh.status, ueh.expiration_date
      FROM user_exemption_history ueh
      JOIN medicaid_exemptions me ON me.id = ueh.medicaid_exemption_id
      WHERE ueh.user_id = ${userId}
        AND ueh.status = 'approved'
        AND (ueh.expiration_date IS NULL OR ueh.expiration_date > NOW())
      ORDER BY ueh.effective_date DESC
      LIMIT 1
    `);
    const rows = (result as any).rows || result;
    if (!rows || rows.length === 0) return null;

    return {
      exemptionName: rows[0].exemption_name,
      status: rows[0].status,
      expirationDate: rows[0].expiration_date ? rows[0].expiration_date.toISOString().split("T")[0] : null,
    };
  } catch (error: any) {
    console.error(`📞 Voice: Exemption lookup error:`, error.message);
    return null;
  }
}

async function getUnreadExemptionMessages(userId: string): Promise<UnreadMessage[]> {
  try {
    const result = await db.execute(sql`
      SELECT n.id as note_id, n.exemption_id as parent_id, n.note_text, 
             n.created_at, u.username as author_username
      FROM user_exemption_notes n
      JOIN user_exemption_history ueh ON ueh.id = n.exemption_id
      JOIN users u ON u.id = n.author_user_id
      WHERE ueh.user_id = ${userId}
        AND n.author_type = 'state_admin'
        AND n.is_internal = false
        AND n.read_at IS NULL
      ORDER BY n.created_at ASC
    `);
    const rows = (result as any).rows || result;
    if (!rows || rows.length === 0) return [];

    return rows.map((row: any) => ({
      noteId: row.note_id,
      parentId: row.parent_id,
      parentType: "exemption" as const,
      noteText: row.note_text,
      authorUsername: row.author_username || "your case manager",
      createdAt: row.created_at?.toISOString?.() || row.created_at,
    }));
  } catch (error: any) {
    console.error(`📞 Voice: Unread exemption messages lookup error:`, error.message);
    return [];
  }
}

async function getUnreadRedeterminationMessages(userId: string): Promise<UnreadMessage[]> {
  try {
    const result = await db.execute(sql`
      SELECT n.id as note_id, n.review_id as parent_id, n.note_text,
             n.created_at, u.username as author_username
      FROM redetermination_review_notes n
      JOIN redetermination_reviews rr ON rr.id = n.review_id
      JOIN users u ON u.id = n.author_user_id
      WHERE rr.user_id = ${userId}
        AND n.author_type = 'state_admin'
        AND n.is_internal = false
        AND n.read_at IS NULL
      ORDER BY n.created_at ASC
    `);
    const rows = (result as any).rows || result;
    if (!rows || rows.length === 0) return [];

    return rows.map((row: any) => ({
      noteId: row.note_id,
      parentId: row.parent_id,
      parentType: "redetermination" as const,
      noteText: row.note_text,
      authorUsername: row.author_username || "your case manager",
      createdAt: row.created_at?.toISOString?.() || row.created_at,
    }));
  } catch (error: any) {
    console.error(`📞 Voice: Unread redetermination messages lookup error:`, error.message);
    return [];
  }
}
