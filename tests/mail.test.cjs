// node --test tests/mail.test.cjs
const {test}=require("node:test"), assert=require("node:assert/strict");
const path=require("node:path"),{createHmac}=require("node:crypto");
const {fixture,load,root}=require("./mail-db.cjs");
const {normalizeMessage}=load(path.join(root,"lib/aurinko.ts"));
const {decideReply}=load(path.join(root,"lib/mail-rules.ts"));
const inbox={direction:"received",from:"other@example.test"};
async function start(){
  const f=fixture(); await f.create();
  assert.equal(f.tables.tasks.length,1);
  return f;
}
test("new: subject-only, body-only, no match",async()=>{
  for (const [subject,body,hit] of [["地盘","无",true],["楼层","地盘",true],["楼层","无",false]]) {
    const f=fixture();
    await f.receive({subject,body});
    assert.equal(f.tables.inbox_items.length,+hit);
    assert.equal(f.tables.tasks.length,0);
  }
});
test("new: subject takes priority, repeated webhook and double click",async()=>{
  const f=fixture();
  await Promise.all([1,2].map(()=>f.receive({subject:"开工",body:"地盘"})));
  assert.equal(f.tables.inbox_items.length,1);
  assert.equal(f.tables.inbox_items[0].matched_keyword,"开工");
  await Promise.all([1,2].map(()=>f.act(f.tables.inbox_items[0])));
  assert.equal(f.tables.tasks.length,1);
  assert.equal(f.tables.tasks[0].status_index,3);
});
test("sent new mail is not a received draft",async()=>{
  assert.equal((await fixture().receive({direction:"sent"})).skipped,"sent_new");
});
test("two siblings move one card twice; handler matrix follows",async()=>{
  const f=await start();
  assert.equal((await f.reply("已开工。")).status,"开工");
  assert.equal(f.tables.tasks[0].handler_name,"施工队");
  assert.equal((await f.reply("进度：完工")).status,"完工");
  assert.equal(f.tables.tasks[0].handler_id,"inspector");
  assert.equal(f.tables.task_events.length,2);
});
test("reply-to-reply with parent ID only",async()=>{
  const f=await start();
  await f.reply("已开工",{messageId:"<r1@test>"});
  assert.equal((await f.reply("已完工",{inReplyTo:"r1@test",subject:"Re: 改标题"})).status,"完工");
});
test("Outlook internetMessageId and references, not provider-local ID",async()=>{
  const f=fixture();
  await f.create(normalizeMessage({subject:"地盘",id:"provider",internetMessageId:"<a@b>",sysLabels:["inbox"]}));
  const msg=normalizeMessage({sysLabels:["sent"],id:"out",body:"<p>开工</p>",subject:"Re: 工程",internetHeaders:[{name:"References",value:"<a@b> <r@b>"}]});
  assert.equal((await f.receive(msg)).status,"开工");
});
test("only Sent is trusted; external review, manual apply and event",async()=>{
  const f=await start();
  assert.equal((await f.reply("已开工",inbox)).action,"reply_pending");
  assert.equal(f.tables.tasks[0].status_index,0);
  const item=f.tables.inbox_items.at(-1);
  assert.equal((await f.act(item)).action,"reply_applied");
  assert.equal(f.tables.task_events[0].actor_id,"owner");
  assert.equal((await f.act(item)).already,"applied");
  assert.equal(f.tables.task_events.length,1);
});
test("unverified direction, non-command, missing ID and title only never auto-apply",async()=>{
  for (const [text,over] of [["开工",{direction:"unknown"}],["昨天已经开工了",{}],["开工",{messageId:null}],["开工",{inReplyTo:null}]]){
    const f=await start();
    assert.equal((await f.reply(text,over)).action,"reply_pending");
    assert.equal(f.tables.tasks[0].status_index,0);
  }
});
test("do not pick a task from a partial or ambiguous title",async()=>{
  const f=await start();
  assert.equal((await f.reply("完工",{subject:"Re: A 栋",inReplyTo:null})).skipped,"no_unique_task");
  await f.create({messageId:"<other@demo>"});
  assert.equal((await f.reply("完工",{inReplyTo:null})).skipped,"no_unique_task");
  assert.equal((await f.reply("完工",{references:"<other@demo>"})).skipped,"no_unique_task");
});
test("scope by workspace even on identical IDs, never link manual tasks",async()=>{
  const f=await start();const t=f.tables.tasks[0];
  t.workspace_id="another";
  assert.equal((await f.reply("完工")).skipped,"no_unique_task");
  t.workspace_id="w";t.source="manual";
  assert.equal((await f.reply("完工")).skipped,"no_unique_task");
});
test("redelivery cannot move again even after the task changed manually",async()=>{
  const f=await start();
  await Promise.all([1,2,3].map(()=>f.reply("开工",{messageId:"<same@b>"})));
  f.tables.tasks[0].status_index=0;
  assert.equal((await f.reply("开工",{messageId:"<same@b>"})).skipped,"duplicate");
  assert.equal(f.tables.task_events.length,1);
});
test("same stage, older stage, stale review",async()=>{
  const f=await start();await f.reply("开工",inbox);const r=f.tables.inbox_items.at(-1);
  await f.reply("完工");
  for(const text of ["开工","完工"]) assert.equal((await f.reply(text)).skipped,"not_forward");
  assert.equal((await f.act(r)).status,409);
  assert.equal(f.tables.tasks[0].status_index,4);
});
test("unmapped never increments; require selection",async()=>{
  const f=await start();
  assert.equal((await f.reply("报价")).action,"reply_pending");
  const r=f.tables.inbox_items.at(-1);
  assert.equal((await f.act(r)).status,409);
  assert.equal((await f.act(r,"apply",{target_status_index:1,target_name:"出报价"})).action,"reply_applied");
});
test("explicit keyword mapping, same name and different target",async()=>{
  const f=await start(); f.tpl.reply_keywords=[{keyword:"报价",target:"出报价"},{keyword:"开工",target:"完工"}];
  assert.equal((await f.reply("已报价")).status,"出报价");
  assert.equal((await f.reply("【开工】")).status,"完工");
});
test("conflict, denial, queries, plans, quote history and empty body",async()=>{
  const f=await start();
  for (const text of ["已开工，已完工","未完工","还没完工，何时完工？","明天开工","请报价","预计周五完工","收到\\nFrom: client\\n完工","收到\\n> 开工","<p>收到</p><div id='divRplyFwdMsg'>完工</div>","<blockquote>开工</blockquote>",""]){
    assert.ok((await f.reply(text.replaceAll("\\n","\n"),{subject:"Re: 完工"})).skipped,text);
  }
  assert.equal(f.tables.task_events.length,0);
});
test("English word boundaries and multi-language templates",()=>{
  const t={statuses:["Open","Done"],reply_keywords:[{keyword:"complete",target:"Done"}]};
  for(const body of ["incomplete","not complete","complete?","will complete"]) assert.equal(decideReply(body,t,0,"sent",true).action,"skip");
  assert.equal(decideReply("Status: COMPLETE",t,0,"sent",true).action,"auto");
});
test("ignore draft, junk, automated and reply-history-only messages",()=>{
  for(const k of ["draft","junk","trash"]) assert.equal(normalizeMessage({sysLabels:["sent",k],body:"完工"}),null);
  assert.equal(normalizeMessage({internetHeaders:[{name:"Auto-Submitted",value:"auto-replied"}]}),null);
  assert.equal(normalizeMessage({snippet:"完工"}).body,"");
});
test("signed synthetic notification through route, normalization, storage and board transition",async()=>{
  const f=await start();f.account.connection={accessToken:"test-only"};
  const fakeFetch=global.fetch, old=process.env.AURINKO_WEBHOOK_SECRET;
  const url="https://example.test/api/email/aurinko";
  const route=load(path.join(root,"app/api/email/aurinko/route.ts"),{"@supabase/supabase-js":{createClient:()=>f.db}});
  const body=JSON.stringify({accountId:"acct",payloads:[{id:"R2",changeType:"created"}]});
  const stamp=Math.floor(Date.now()/1000).toString();
  const sig=createHmac("sha256","test-only").update("v0:"+stamp+":"+body).digest("hex");
  const req=(sign)=>new Request(url,{method:"POST",headers:{"x-aurinko-request-timestamp":stamp,"x-aurinko-signature":sign},body});
  try{
    process.env.AURINKO_WEBHOOK_SECRET="test-only";
    global.fetch=async()=>Response.json({sysLabels:["sent"],subject:"Re: 地盘",body:"已开工",id:"R2",inReplyTo:"<root@demo>"});
    assert.equal((await route.POST(req("bad"))).status,401);
    assert.equal(f.tables.tasks[0].status_index,0);
    assert.equal((await route.POST(req(sig))).status,200);
    assert.equal(f.tables.tasks[0].status_index,3);
    await route.POST(req(sig));
    assert.equal(f.tables.task_events.length,1);
  }finally{
    global.fetch=fakeFetch;
    if(old===undefined)delete process.env.AURINKO_WEBHOOK_SECRET;else process.env.AURINKO_WEBHOOK_SECRET=old;
  }
});

// V2: common site correspondence, cautious drafts and thread continuity.
test("questions about future work start at intake, not at the mentioned stage",async()=>{
  for (const subject of ["为何还未完工？","开工日期请确认","明日開工","A 栋完工时间"]){
    const f=fixture();
    const card=await f.create({subject});
    assert.equal(card.status_index,0,subject);
  }
  const f=fixture();
  assert.equal((await f.create({subject:"完工",body:"未完工，请查明。"})).status_index,0);
});
test("draft override validates the column and uses its handler",async()=>{
  const f=fixture(); await f.receive();const draft=f.tables.inbox_items[0];
  assert.equal((await f.act(draft,"apply",{target_status_index:12})).status,409);
  assert.equal((await f.act(draft,"apply",{target_status_index:3,target_name:"完工"})).status,409);
  const res=await f.act(draft,"apply",{target_status_index:3,target_name:"开工"});
  assert.equal(res.task.handler_name,"施工队");
});
test("progress survives business greetings, courtesy and bilingual forms",()=>{
  const {tpl}=fixture();
  const en={...tpl,statuses:["Issue Found","Quoting","Awaiting Quote","Work Started","Completed","Invoiced"],reply_keywords:["quote","start","complete"]};
  for(const [i,lines] of [
    [1,["已報價，請查收。","We have submitted our quotation.","Quotation submitted."]],
    [3,["已開工。","已开工，现场照片见附件。","Dear Mr Lee,\nWork has started on site.\nPlease see attached.","Work started","Status: Work Started"]],
    [4,["工程已完工，請查閱附件。","The works have been completed. Please find attached photos.","Status: Completed","Work is complete. Please see attached."]]
  ])for(const body of lines)for (const template of [tpl,en]){
    const r=decideReply(body,template,0,"sent",true);
    assert.equal(r.action,"auto",body);assert.equal(r.target,i,body);
    assert.equal(decideReply(body,template,0,"received",true).action,"review",body);
  }
});
test("never infer missing status or re-enable a deleted rule",()=>{
  const {tpl}=fixture();
  assert.equal(decideReply("Work has started.",{...tpl,reply_keywords:[]},0,"sent",true).reason,"no_match");
  assert.equal(decideReply("Work has started.",{...tpl,reply_keywords:[{keyword:"开工",target:"已删除"}]},0,"sent",true).reason,"missing");
  assert.equal(decideReply("Work has started.",{...tpl,statuses:["待处理","跟进"]},0,"sent",true).reason,"missing");
});
test("future, ambiguous, partial, cancelled and contradictory statements never auto-complete",()=>{
  const {tpl}=fixture();
  for(const body of ["明日开工","开工\n暂缓执行","已完工！\n更正：仅部分完工","Work has started.\nPlease put this on hold.","已完工，仍有漏水","部分完工","已开工，预计周五完成","已完工。A 座除外。","The works have not been completed.","已開工？","Work has started.\nActually, this refers to another job."]){
    assert.notEqual(decideReply(body,tpl,0,"sent",true).action,"auto",body);
  }
});
test("mailbox attachment signal required for quotations that only refer to an attachment",async()=>{
  for (const body of ["Please find attached our quotation for your review.","Please see attached quotation.","報價單見附件，請查收。"]){
    const g=await start();
    const msg=normalizeMessage({subject:"Re: 地盘",body,id:"att1",hasAttachments:true,sysLabels:["sent"],inReplyTo:"<root@demo>"});
    assert.equal((await g.receive(msg)).status,"出报价",body);
    const f=await start();
    assert.equal((await f.reply(body)).action,"reply_pending",body);
    assert.equal((await f.act(f.tables.inbox_items.at(-1))).action,"reply_applied");
  }
});
test("review-only keyword cannot be bypassed via a translation or courtesy",async()=>{
  for(const body of ["已完工","Work completed.","工程已完工，請查收。"]){
    const f=await start(); f.tpl.reply_keywords=[{keyword:"完工",target:"完工",reviewOnly:true}];
    assert.equal(decideReply(body,f.tpl,0,"sent",true).reason,"restricted");
    assert.equal((await f.reply(body)).action,"reply_pending");
    assert.equal(f.tables.tasks[0].status_index,0);
    assert.equal((await f.act(f.tables.inbox_items.at(-1))).action,"reply_applied");
  }
});
test("one acknowledgment links a later reply without storing its text",async()=>{
  const f=await start();
  await f.reply("收到，谢谢",{messageId:"<ack@x>",...inbox});
  const link=f.tables.inbox_items.at(-1);
  assert.equal(link.status,"ignored");assert.equal(link.body,undefined);assert.equal(link.from_email,undefined);
  assert.equal((await f.reply("開工",{inReplyTo:"<ack@x>",subject:"Re: New subject"})).status,"开工");
});
test("title-only match never establishes a trusted parent",async()=>{
  const f=await start();
  await f.reply("开工",{messageId:"<guess@x>",inReplyTo:null});
  assert.equal((await f.reply("已完工",{inReplyTo:"<guess@x>",subject:"Re: Changed"})).skipped,"no_unique_task");
});
test("progress while draft is open waits for confirmation, then review",async()=>{
  const f=fixture();await f.receive();const draft=f.tables.inbox_items[0];
  assert.equal((await f.reply("收到",{messageId:"<ack@x>"})).action,"waiting_for_draft");
  const args={messageId:"<early@x>",inReplyTo:"<ack@x>",subject:"Re: Changed"};
  assert.equal((await f.reply("已开工",args)).action,"waiting_for_draft");
  assert.equal((await f.reply("已开工",args)).skipped,"duplicate");
  assert.equal(f.tables.tasks.length,0);
  const {task}=await f.act(draft);assert.equal(task.status_index,0);
  const pending=f.tables.inbox_items.filter(r=>r.status==="pending");assert.equal(pending.length,1);
  assert.equal(pending[0].ref_task_id,task.id);
  assert.equal((await f.act(pending[0])).action,"reply_applied");
  assert.equal((await f.reply("已完工",{inReplyTo:"<early@x>",subject:"Re: updated"})).status,"完工");
});
test("ignore draft also clears the early suggestion",async()=>{
  const f=fixture();await f.receive();await f.reply("开工");
  await f.act(f.tables.inbox_items[0],"ignore");
  assert.equal(f.tables.tasks.length,0);assert.equal(f.tables.inbox_items[1].status,"ignored");
  assert.equal(f.tables.inbox_items[1].body,null);
});
test("pending draft wins over unrelated identical title, mixed references are blocked",async()=>{
  const f=await start();await f.receive({messageId:"<other>"});
  assert.equal((await f.reply("完工",{inReplyTo:"<other>"})).action,"waiting_for_draft");
  assert.equal((await f.reply("完工",{references:"<other>"})).skipped,"no_unique_task");
  assert.equal(f.tables.tasks[0].status_index,0);
});
test("overlong reference chains never authorize an automatic move",async()=>{
  const f=await start();const references=Array.from({length:22},(_,i)=>"<r"+i+">").join(" ");
  assert.equal((await f.reply("开工",{references})).action,"reply_pending");
  assert.equal(f.tables.tasks[0].status_index,0);
});
