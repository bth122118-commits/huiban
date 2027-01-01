import { getAdminClient, applyStatusTransition, handlerFor, splitHandler } from "@/lib/supabase";
import { authorize } from "@/lib/api-auth";
import { mailTitle, decideReply } from "@/lib/mail-rules";
import { settleEarlyReplies } from "@/lib/email-ingest";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const workspaceId = new URL(req.url).searchParams.get("workspace_id");
  if (!workspaceId) return Response.json({ error: "missing workspace_id" }, { status: 400 });

  const auth = await authorize(req, workspaceId);
  if ("error" in auth) return auth.error;

  const db = getAdminClient();
  const { data, error } = await db
    .from("inbox_items")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  if (error) return Response.json({ error: error.message }, { status: 500 });

  const drafts = (data || []).filter((i) => i.kind === "create");
  const replies = (data || []).filter((i) => i.kind === "reply");
  return Response.json({ drafts, replies });
}

export async function POST(req: Request) {
  const body = await req.json();
  const { id, action } = body || {};
  if (!id || !action) return Response.json({ error: "missing id or action" }, { status: 400 });

  const db = getAdminClient();
  const { data: item } = await db.from("inbox_items").select("*").eq("id", id).maybeSingle();
  if (!item) return Response.json({ error: "not found" }, { status: 404 });
  const auth = await authorize(req, item.workspace_id);
  if ("error" in auth) return auth.error;
  if (item.status !== "pending") {
    if (item.kind==="create") await settleEarlyReplies(db,item);
    return Response.json({ already: item.status });
  }

  if (action === "ignore") {
    const {data:ignored,error} = await db.from("inbox_items").update({ status: "ignored" }).eq("id", id).eq("status","pending").select("*").maybeSingle();
    if (error) return Response.json({error:"ignore_failed"},{status:500});
    if (ignored?.kind==="create") await settleEarlyReplies(db,ignored);
    return Response.json({ ok: true, action: "ignored" });
  }
  if (action !== "apply") return Response.json({ error: "unknown action" }, { status: 400 });

  if (item.kind === "create") {
    const { data: template } = await db.from("templates").select("*").eq("id", item.template_id).eq("workspace_id",item.workspace_id).maybeSingle();
    if (!template) return Response.json({ error: "template not found" }, { status: 404 });

    const cat = template.categories?.[0] || null;
    const statusIndex = body.target_status_index ?? item.target_status_index ?? 0;
    if (!Number.isInteger(statusIndex) || !template.statuses?.[statusIndex] ||
      (body.target_name !== undefined && template.statuses[statusIndex]!==body.target_name)) {
      return Response.json({error:"stale_draft"},{status:409});
    }
    const cell = handlerFor(template, cat, statusIndex);
    let { id: hid, name: hname } = splitHandler(cell);
    if (!hid && !hname) hid = auth.userId;
    const title = mailTitle(item.subject || "") || item.subject || item.matched_keyword || "Email";

    const { data: task, error } = await db.from("tasks").insert({
      id: item.id, // one task per confirmed draft, even on a double click
      workspace_id: item.workspace_id, template_id: item.template_id,
      title, description: item.body || "", source: "mail",
      publisher_id: auth.userId, category: cat, handler_id: hid, handler_name: hname,
      priority: "normal", due_date: null, status_index: statusIndex,
      fresh: true, thread_id: item.thread_id || null,
    }).select().single();
    if (error && error.code !== "23505") return Response.json({ error: error.message }, { status: 500 });
    const created = task || (await db.from("tasks").select("*").eq("workspace_id",item.workspace_id)
      .eq("id",item.id).eq("template_id",item.template_id).eq("source","mail").maybeSingle()).data;
    if (!created) return Response.json({error:"draft_conflict"},{status:409});
    const {error: done} = await db.from("inbox_items").update({ status: "applied",ref_task_id:created.id,target_status_index:created.status_index }).eq("id",id);
    if (done) return Response.json({error:"confirm_failed"},{status:500});
    await settleEarlyReplies(db,{...item,status:"applied",ref_task_id:created.id});
    return Response.json({ ok: true, action: "created", task:created });
  }

  // kind === 'reply'
  const { data: task, error: lookupError } = await db.from("tasks").select("*").eq("id", item.ref_task_id)
    .eq("workspace_id",item.workspace_id).eq("template_id",item.template_id).maybeSingle();
  if (lookupError) return Response.json({error:"lookup_failed"},{status:500});
  if (!task) {
    await db.from("inbox_items").update({ status: "ignored" }).eq("id", id);
    return Response.json({ ok: true, action: "skipped", reason: "ref_task_missing" });
  }
  const { data: template } = await db.from("templates").select("*").eq("id", task.template_id).eq("workspace_id",item.workspace_id).maybeSingle();
  if (!template) return Response.json({ error: "template not found" }, { status: 404 });

  const statuses: string[] = template.statuses || [];
  const target = item.target_status_index ?? body.target_status_index;
  const check = decideReply(item.body || "",template,task.status_index,"received",false);
  const stale = () => Response.json({error:"stale_suggestion"},{status:409});
  if (check.action === "skip" || check.target !== item.target_status_index ||
      !Number.isInteger(target) || target <= task.status_index || target >= statuses.length ||
      (body.target_name !== undefined && statuses[target] !== body.target_name)) return stale();
  const changed = await applyStatusTransition(db, task, template, target, {
    actorId: auth.userId, expectedStatus:task.status_index,
    note: template.lang === "en" ? `Reviewed reply · ${item.matched_keyword}` : `确认回复 · ${item.matched_keyword}`,
  });
  if (!changed) return stale();
  const {error: done} = await db.from("inbox_items").update({ status:"applied",target_status_index:target }).eq("id", id);
  if (done) return Response.json({error:"confirm_failed"},{status:500});
  return Response.json({ ok: true, action: "reply_applied", status: statuses[target] });
}
