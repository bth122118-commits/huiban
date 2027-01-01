import { createHmac, timingSafeEqual } from "crypto";

// =====================================================================
// 汇办 Huiban · Aurinko 统一邮箱 API 客户端（服务端）
// 文档：https://docs.aurinko.io
// 账户 OAuth 流程：authorize → 回调 code → token 换 accountToken → 用 Bearer 调 API
// =====================================================================

const BASE = "https://api.aurinko.io/v1";

export function aurinkoClientId(): string { return process.env.AURINKO_CLIENT_ID!; }
function aurinkoClientSecret(): string { return process.env.AURINKO_CLIENT_SECRET!; }

// ── 1. 授权 URL（把用户重定向到 Aurinko 去授权 Outlook 邮箱）───────────
// 仅接 Outlook / Office365，暂不接入其它邮箱。
export function authorizeUrl(returnUrl: string, state: string): string {
  const q = new URLSearchParams({
    clientId: aurinkoClientId(),
    serviceType: "Office365",
    // Aurinko 抽象 scope：Mail.ReadWrite 不含发件，加 Mail.Send 才能发。
    // Office365 侧 Aurinko 会隐式请求 offline_access/openid/profile/User.Read/MailboxSettings.Read。
    scopes: "Mail.ReadWrite Mail.Send",
    responseType: "code",
    returnUrl,
    state,
  });
  return `${BASE}/auth/authorize?${q.toString()}`;
}

// ── 2. 用回调返回的 code 换 accountToken（Basic Auth：clientId:secret）──
export async function exchangeCode(code: string): Promise<{ accountId: number | string; accessToken: string }> {
  const basic = Buffer.from(`${aurinkoClientId()}:${aurinkoClientSecret()}`).toString("base64");
  const res = await fetch(`${BASE}/auth/token/${encodeURIComponent(code)}`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}` },
  });
  if (!res.ok) throw new Error(`Aurinko token exchange failed: ${res.status}`);
  return res.json();
}

// ── 3. 订阅「新邮件」webhook（per-account）─────────────────────────────
export async function subscribeWebhook(accessToken: string, notificationUrl: string): Promise<void> {
  const res = await fetch(`${BASE}/subscriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ resource: "/email/messages", notificationUrl }),
  });
  if (!res.ok) throw new Error(`Aurinko subscribe failed: ${res.status}`);
}

// ── 4. 取单封邮件内容 ──────────────────────────────────────────────────
export async function fetchMessage(accessToken: string, id: string): Promise<any | null> {
  const res = await fetch(`${BASE}/email/messages/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  return res.json();
}

// Only the authenticated provider's Sent label can authorize an automatic move.
// From alone is not authoritative. RFC IDs link messages across providers.
export function normalizeMessage(m: any): import("./email-ingest").InboundMessage | null {
  if (!m) return null;
  const labels = new Set<string>((Array.isArray(m.sysLabels) ? m.sysLabels : []).map((v:unknown)=>String(v).toLowerCase()));
  if (m.isDraft || ["draft","junk","trash"].some(k=>labels.has(k))) return null;
  const headers: Record<string,string> = {};
  for (const src of [m.headers,m.internetHeaders]) {
    if (Array.isArray(src)) {
      for (const h of src) if (h?.name && h?.value) headers[String(h.name).toLowerCase()] = String(h.value);
    } else if (src && typeof src === "object") {
      for (const [name,value] of Object.entries(src)) headers[name.toLowerCase()] = String(value);
    }
  }
  const subject = String(m.subject || "");
  if ((headers["auto-submitted"] && !/^no$/i.test(headers["auto-submitted"])) ||
      /^(?:automatic reply|out of office|自动回复|自動回覆|undeliverable)\s*[:：]/i.test(subject)) return null;
  const body = typeof m.body === "string" ? m.body : m.body?.content || m.text || "";
  const sent = labels.has("sent") && !labels.has("inbox");
  return {
    subject, body:String(body).slice(0,32000),
    hasAttachments: m.hasAttachments === true,
    from:typeof m.from === "string" ? m.from : m.from?.email || m.from?.address || m.from?.name || "",
    direction:sent ? "sent" : labels.has("inbox") ? "received" : "unknown",
    messageId:headers["message-id"] || m.internetMessageId || m.messageId || m.id || null,
    inReplyTo:headers["in-reply-to"] || m.inReplyTo || null,
    references:headers.references || (Array.isArray(m.references) ? m.references.join(" ") : m.references) || null,
  };
}

// https://docs.aurinko.io/unified-apis/webhooks-api/authentication
export function verifyWebhookSignature(req: Request, rawBody: string): boolean {
  const secret = process.env.AURINKO_WEBHOOK_SECRET;
  const timestamp = req.headers.get("x-aurinko-request-timestamp");
  const sig = req.headers.get("x-aurinko-signature");
  if (!secret || !timestamp || !sig || !/^[0-9a-f]{64}$/i.test(sig)) return false;
  if (!/^\d+$/.test(timestamp) || Math.abs(Date.now()/1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac("sha256",secret).update(`v0:${timestamp}:${rawBody}`).digest();
  return timingSafeEqual(expected,Buffer.from(sig,"hex"));
}
