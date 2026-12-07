import "server-only";
import webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export const pushEnabled = () =>
  !!(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.SUPABASE_SECRET_KEY);

// Sends new notifications to students' phones (if they turned this on).
// Safe to call often: each notification is only ever sent once.
export async function dispatchPush() {
  if (!pushEnabled()) return { sent: 0 };
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@example.com",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );

  const admin = createAdminClient();
  const { data: batch } = await admin.rpc("claim_push_batch", { p_limit: 300 });
  if (!batch?.length) return { sent: 0 };

  const recipients = [...new Set(batch.map((n) => n.recipient_id))];
  const { data: subscriptions } = await admin
    .from("push_subscriptions")
    .select("id, profile_id, endpoint, p256dh, auth")
    .in("profile_id", recipients);
  if (!subscriptions?.length) return { sent: 0 };

  let sent = 0;
  const dead: string[] = [];
  // For each notification: did at least one phone get it, and did any send fail for a temporary reason?
  const delivered = new Set<string>();
  const failedTemporarily = new Set<string>();
  await Promise.all(
    batch.flatMap((n) =>
      subscriptions
        .filter((s) => s.profile_id === n.recipient_id)
        .map(async (s) => {
          try {
            await webpush.sendNotification(
              { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
              JSON.stringify({ title: n.title, body: n.body, url: n.link ?? "/notifications" }),
              { TTL: 60 * 60 * 12 },
            );
            sent++;
            delivered.add(n.id);
          } catch (error) {
            // 404/410 means the phone unsubscribed: forget it. Anything else (network, push service busy) may work later.
            const status = (error as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) dead.push(s.id);
            else failedTemporarily.add(n.id);
          }
        }),
    ),
  );
  if (dead.length) await admin.from("push_subscriptions").delete().in("id", dead);
  // Hand back notifications that reached nobody because of a temporary failure. The database allows 3 tries in all,
  // and only notifications under an hour old are ever sent, so this cannot loop or spam.
  const retry = [...failedTemporarily].filter((id) => !delivered.has(id));
  if (retry.length) await (admin as unknown as { rpc: (f: string, a: object) => PromiseLike<unknown> }).rpc("release_push", { p_ids: retry });
  return { sent };
}
