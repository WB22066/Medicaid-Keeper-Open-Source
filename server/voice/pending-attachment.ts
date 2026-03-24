interface PendingAttachment {
  activityId: string;
  userId: string;
  phone: string;
  activitySummary: string;
  expiresAt: number;
  awaitingMedia: boolean;
}

const ATTACHMENT_WINDOW_MS = 2 * 60 * 60 * 1000;
const pendingAttachments = new Map<string, PendingAttachment>();

function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

export function registerPendingAttachment(
  phone: string,
  activityId: string,
  userId: string,
  activitySummary: string
): void {
  const key = normalizePhone(phone);
  pendingAttachments.set(key, {
    activityId,
    userId,
    phone,
    activitySummary,
    expiresAt: Date.now() + ATTACHMENT_WINDOW_MS,
    awaitingMedia: false,
  });
  console.log(`📎 Voice: Registered pending attachment for ${key} -> activity ${activityId} (expires in 2h)`);
}

export function getPendingAttachment(phone: string): PendingAttachment | null {
  const key = normalizePhone(phone);
  const pending = pendingAttachments.get(key);
  if (!pending) return null;

  if (Date.now() > pending.expiresAt) {
    pendingAttachments.delete(key);
    console.log(`📎 Voice: Pending attachment expired for ${key}`);
    return null;
  }

  return pending;
}

export function setAwaitingMedia(phone: string): void {
  const key = normalizePhone(phone);
  const pending = pendingAttachments.get(key);
  if (pending) {
    pending.awaitingMedia = true;
  }
}

export function clearPendingAttachment(phone: string): void {
  const key = normalizePhone(phone);
  pendingAttachments.delete(key);
  console.log(`📎 Voice: Cleared pending attachment for ${key}`);
}

setInterval(() => {
  const now = Date.now();
  const keys = Array.from(pendingAttachments.keys());
  for (const key of keys) {
    const pending = pendingAttachments.get(key);
    if (pending && now > pending.expiresAt) {
      pendingAttachments.delete(key);
    }
  }
}, 10 * 60 * 1000);
