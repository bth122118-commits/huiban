import { createClient } from "@supabase/supabase-js";
import { verifyWebhookSignature, fetchMessage, normalizeMessage } from "@/lib/aurinko";
import { ingestMessage } from "@/lib/email-ingest";

const supabase = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
export const runtime = "nodejs";

// Aurinko「新邮件」webhook：payload = { accountId, payloads: [{ id, changeType }] }
export async function POST(req: Request) {
  const url = new URL(req.url);
  // Aurinko 订阅验证：URL 带 validationToken，原样回显该 token（纯文本）即可通过
  const validationToken = url.searchParams.get("validationToken");
  if (validationToken) {
    return new Response(validationToken, { status: 200, headers: { "Content-Type": "text/plain" } });
  }

  const rawBody = await req.text();
  if (!rawBody.trim()) return Response.json({ ok:true, skipped:"empty_body" });
  if (!process.env.AURINKO_WEBHOOK_SECRET) return Response.json({error:"webhook_not_configured"},{status:503});
  if (!verifyWebhookSignature(req,rawBody)) return Response.json({error:"invalid_signature"},{status:401});

  const db = supabase();
  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    // 非 JSON 也回 200，避免把验证/未知请求挡掉
    return Response.json({ ok: true, skipped: "non_json" });
  }

  const accountId = payload.accountId ?? payload.account_id ?? null;
  const items: any[] = payload.payloads || [];
  if (!accountId || !items.length) return Response.json({ ok: true, skipped: "empty" });

  const { data: account } = await db
    .from("email_accounts")
    .select("workspace_id, template_id, connection")
    .eq("provider_account_id", String(accountId))
    .maybeSingle();
  if (!account) {
    await db.from("webhook_log").insert({ event: "webhook_no_account", detail: JSON.stringify({ accountId }) }).then(() => {}, () => {});
    return Response.json({ ok: true, skipped: "no_account" });
  }

  const token = account.connection?.accessToken;
  if (!token) return Response.json({ ok: true, skipped: "no_token" });

  let processed = 0;
  const results: string[] = [];
  const errors: string[] = [];
  for (const it of items) {
    if (it.changeType !== "created") continue;
    const m = await fetchMessage(token, it.id);
    if (!m) { errors.push("fetch_failed"); continue; }
    const msg = normalizeMessage(m);
    if (!msg || (!msg.subject && !msg.body)) { results.push("ignored"); continue; }
    const result = await ingestMessage(db, account, msg);
    results.push("action" in result ? result.action : result.skipped);
    processed++;
  }

  await db.from("webhook_log").insert({
    event: "webhook_result",
    detail: JSON.stringify({ accountId, items: items.length, processed, results, errors }),
  }).then(() => {}, () => {});

  return Response.json({ ok: !errors.length, processed },{ status: errors.length ? 503 : 200 });
}
