import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { applyStatusTransition } from "./supabase";
import { authoredBody, decideReply, draftMatch, mailTitle, replyPrefix, type Direction } from "./mail-rules";

export type InboundMessage = {
  from: string; subject: string; body: string;
  messageId: string | null; inReplyTo: string | null; references: string | null;
  direction?: Direction;
  hasAttachments?: boolean;
};

export type IngestResult =
  | { ok: true; action: "reply_applied"; task_id: string; status: string }
  | { ok: true; action: "reply_pending"; task_id: string }
  | { ok: true; action: "waiting_for_draft" }
  | { ok: true; action: "draft_created"; keyword: string }
  | { ok: true; skipped: string };

function cleanId(id: string) { return id.trim().replace(/^<|>$/g,""); }

// Deterministic UUIDv8 for the existing inbox_items primary key. Two deliveries
// compete for one INSERT. Sibling replies have different IDs even with one parent.
function itemKey(workspace: string, id: string) {
  const b = createHash("sha256").update(JSON.stringify(["mail-v1",workspace,cleanId(id)])).digest().subarray(0,16);
  b[6] = (b[6]&15)|128;
  b[8] = (b[8]&63)|128;
  return b.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
async function checked<T>(query: PromiseLike<{data:T;error:any}>): Promise<T> {
  const {data,error} = await query;
  if (error) throw error;
  return data;
}
async function record(db: SupabaseClient, row: Record<string, unknown>) {
  const {data,error} = await db.from("inbox_items").insert(row).select("id").single();
  if (error?.code === "23505") return null;
  if (error) throw error;
  return data!.id as string;
}

// Use the original Message-ID as the staging key only while the draft is unconfirmed.
// Late and early sides both settle the queue so confirmation can race a reply.
// An early update always requires a human decision, even if it came from Sent.
export async function settleEarlyReplies(db:SupabaseClient, draft:any) {
  if (!draft.thread_id || !["applied","ignored"].includes(draft.status)) return;
  const confirmed = draft.status==="applied" && !!draft.ref_task_id;
  for (const kind of ["waiting","waiting_link"]) {
    await checked(db.from("inbox_items").update({
      status: confirmed && kind==="waiting" ? "pending":"ignored",
      ref_task_id:confirmed ? draft.ref_task_id : null,
      ...(!confirmed ? {subject:null,body:null,from_email:null} : {})
    }).eq("workspace_id",draft.workspace_id).eq("template_id",draft.template_id)
      .eq("kind","reply").eq("thread_id",draft.thread_id).eq("status",kind));
  }
}

type Link = {task:any;exact:boolean} | {draft:any};

async function findTask(db: SupabaseClient, workspace: string, ids: string[], refs: string[], subject: string):Promise<Link|null> {
  const tasks = () => db.from("tasks").select("*").eq("workspace_id",workspace).in("template_id",ids).eq("source","mail");
  const candidates = new Map<string,any>();
  if (refs.length) {
    const variants = refs.flatMap(id=>[id,`<${id}>`]);
    const direct = await checked(tasks().in("thread_id",variants).limit(2));
    for (const task of direct || []) candidates.set(task.id,task);
    // A reply may reference just the most recent message instead of the initial one.
    const parents = await checked(db.from("inbox_items").select("ref_task_id,thread_id,status")
      .eq("workspace_id",workspace).in("template_id",ids).eq("kind","reply").in("id",refs.map(id=>itemKey(workspace,id))));
    const linked = (parents || []).filter(p=>p.thread_id && p.ref_task_id).map(p=>p.ref_task_id);
    if (linked.length) {
      const indirect = await checked(tasks().in("id",linked).limit(2));
      for (const task of indirect || []) candidates.set(task.id,task);
    }
    const roots = (parents || []).filter(p=>p.status==="waiting" || p.status==="waiting_link").map(p=>p.thread_id);
    const drafts = await checked(db.from("inbox_items").select("id,template_id,thread_id,target_status_index")
      .eq("workspace_id",workspace).in("template_id",ids).eq("kind","create").eq("status","pending")
      .in("thread_id",[...variants,...roots]).limit(2));
    if (drafts?.length) {
      if (drafts.length!==1 || candidates.size>1 || (candidates.size===1 && !candidates.has(drafts[0].id))) return null;
      return {draft:drafts[0]};
    }
    if (candidates.size > 1) return null;
    if (candidates.size === 1) return {task:[...candidates.values()][0],exact:true};
  }
  // Older installations sometimes stored a provider ID instead of the RFC Message-ID.
  // Never auto-apply a title match or use it as proof for a later reply.
  const title = mailTitle(subject);
  if (!title) return null;
  const rows = await checked(tasks().eq("title",title).limit(2));
  return rows?.length === 1 ? {task:rows[0],exact:false} : null;
}

export async function ingestMessage(
  db: SupabaseClient,
  account: { workspace_id: string; template_id: string | null },
  msg: InboundMessage
): Promise<IngestResult> {
  const {workspace_id,template_id} = account;
  const skip = (skipped:string): IngestResult => ({ok:true,skipped});
  let query = db.from("templates").select("*").eq("workspace_id",workspace_id);
  if (template_id) query = query.eq("id",template_id);
  const templates = await checked(query);
  if (!templates?.length) return skip("no_template");
  const refs = [...new Set([msg.inReplyTo,msg.references].filter(Boolean).join(" ")
    .split(/[\s,]+|(?<=>)(?=<)/).map(cleanId).filter(id=>id && id.length<=400))];
  // Keep the root and recent parents for long chains, but do not auto-apply a partial match.
  const longChain=refs.length>16;
  if (longChain) refs.splice(2,refs.length-16);
  const direction = msg.direction || "unknown";
  const messageId = msg.messageId?.trim() || null;
  const body = authoredBody(msg.body);
  const row = {
    ...(messageId ? {id:itemKey(workspace_id,messageId)} : {}),
    workspace_id, from_email:msg.from, subject:msg.subject, body, status:"pending"
  };
  if (!refs.length && !replyPrefix.test(msg.subject)) {
    if (direction === "sent") return skip("sent_new");
    // Subject across all templates first, then the unquoted body.
    for (const text of [msg.subject,body]) {
      for (const tpl of templates) {
        const hit = draftMatch(text,tpl,msg.subject+"\n"+body);
        if (!hit || !tpl.statuses?.length) continue;
        const id = await record(db,{...row,template_id:tpl.id,kind:"create",matched_keyword:hit.keyword,
          target_status_index:hit.target,thread_id:messageId});
        return id ? {ok:true,action:"draft_created",keyword:hit.keyword} : skip("duplicate");
      }
    }
    return skip("no_match");
  }
  const match = await findTask(db,workspace_id,templates.map(t=>t.id),refs,msg.subject);
  if (!match) return skip("no_unique_task");
  if ("draft" in match) {
    const draft=match.draft;
    const tpl=templates.find(t=>t.id===draft.template_id)!;
    const result=decideReply(msg.body,tpl,draft.target_status_index ?? 0,direction,false);
    if (result.action==="skip" && !messageId) return skip(result.reason);
    const id=await record(db,{
      ...row,kind:"reply",template_id:draft.template_id,thread_id:draft.thread_id,
      ...(result.action==="skip"
        ? {status:"waiting_link",body:null,subject:null,from_email:null}
        : {status:"waiting",matched_keyword:result.keyword,target_status_index:result.target})
    });
    if (!id) return skip("duplicate");
    const now=await checked(db.from("inbox_items").select("workspace_id,template_id,thread_id,status,ref_task_id")
      .eq("workspace_id",workspace_id).eq("id",draft.id).maybeSingle());
    if (now) await settleEarlyReplies(db,now);
    return {ok:true,action:"waiting_for_draft"};
  }
  const {task,exact} = match;
  const tpl = templates.find(t=>t.id === task.template_id)!;
  const decision = decideReply(msg.body,tpl,task.status_index,direction,exact && !!messageId && !longChain,msg.hasAttachments===true);
  if (decision.action === "skip") {
    // Acknowledgements can be the sole parent of the next status report.
    // Retain an opaque link only. Never save their content or give title guesses authority.
    if (exact && messageId && !longChain) await record(db,{
      id:itemKey(workspace_id,messageId),workspace_id,template_id:tpl.id,kind:"reply",
      status:"ignored",ref_task_id:task.id,thread_id:messageId
    });
    return skip(decision.reason);
  }
  // Reserve before applying. A failed write leaves a visible suggestion instead of losing the reply.
  const id = await record(db,{...row,template_id:tpl.id,kind:"reply",matched_keyword:decision.keyword,
    ref_task_id:task.id,target_status_index:decision.target,thread_id:exact && !longChain ? messageId : null});
  if (!id) return skip("duplicate");
  const pending = {ok:true,action:"reply_pending",task_id:task.id} as const;
  if (decision.action !== "auto" || decision.target === null) return pending;
  const changed = await applyStatusTransition(db,task,tpl,decision.target,{
    actorId:null,expectedStatus:task.status_index,
    note:tpl.lang === "en" ? `Sent reply · ${decision.keyword}` : `已发送回复 · ${decision.keyword}`
  });
  if (!changed) return pending;
  await checked(db.from("inbox_items").update({status:"applied"}).eq("workspace_id",workspace_id).eq("id",id));
  return {ok:true,action:"reply_applied",task_id:task.id,status:tpl.statuses[decision.target]};
}
