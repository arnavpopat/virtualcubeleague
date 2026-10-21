// Server → room broadcasts over the Realtime REST API, on the *private* room
// channel (docs/API.md § Realtime). Clients can't send these: realtime.messages
// has no broadcast insert policy; the service role bypasses RLS.
import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export async function broadcastRoom(admin: Admin, code: string, event: string, payload: Record<string, unknown>) {
  const channel = admin.channel(`room:${code}`, { config: { private: true } });
  try {
    const res = await channel.httpSend(event, payload);
    if (!res.success) console.error("room broadcast failed", { code, event, status: res.status, error: res.error });
  } finally {
    await admin.removeChannel(channel);
  }
}
