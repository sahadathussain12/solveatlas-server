// Create one notification. Callers skip self-notification
// (don't notify people about their own action). Never throws:
// a failed notification must not fail the main action.
export async function createNotification(db, { userId, type, title, body = "", link = "" } = {}) {
  if (!db || !userId || !type || !title) return null;
  try {
    const doc = {
      userId: String(userId),
      type,
      title,
      body,
      link,
      isRead: false,
      createdAt: new Date(),
    };
    const r = await db.collection("notifications").insertOne(doc);
    return r.insertedId;
  } catch {
    return null;
  }
}
