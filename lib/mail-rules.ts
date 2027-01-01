// Pure functions used by both the inbox preview and the server.
export type Rule = string | { keyword: string; target?: string | null; reviewOnly?: boolean };
export type MailTemplate = { statuses: string[]; keywords: Rule[]; reply_keywords: Rule[] };
export type Direction = "sent" | "received" | "unknown";
export type Decision =
  | { action: "skip"; reason: "empty" | "no_match" | "uncertain" | "conflict" | "not_forward" }
  | { action: "review" | "auto"; keyword: string; target: number | null; reason: "sent" | "external" | "identity" | "restricted" | "missing" | "phrase" | "attachment" };

export const replyPrefix = /^\s*(?:(?:re|aw|sv|回复|回覆|答复)\s*[:：]\s*)+/i;
export function mailTitle(value: string) {
  return value.replace(replyPrefix,"").replace(/^(?:follow up|quote request|询价|跟进|待办)\s*[:：]\s*/i,"").trim();
}

// Keep only the newly authored section. Never use the subject as a reply instruction.
export function authoredBody(raw: string) {
  const plain = String(raw || "").slice(0, 32000)
    .split(/<blockquote\b|<(?:div|hr|section)\b[^>]*(?:divRplyFwdMsg|gmail_quote|moz-cite-prefix|yahoo_quoted|appendonsend|mail-editor-reference-message)/i)[0]
    .replace(/<(?:style|head|script)\b[^>]*>[\s\S]*?<\/(?:style|head|script)>/gi, "")
    .replace(/<\/?(?:p|div|br|hr|li|tr|h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(?:nbsp|#160);/gi, " ").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&")
    .replace(/[\u200b-\u200f\ufeff]/g, "").replace(/\r\n?/g,"\n");
  const lines: string[] = [];
  for (const line of plain.split("\n")) {
    const value = line.trim();
    if (/^(?:>|-{2,}\s*(?:original message|forwarded message|原始邮件|原始郵件)|(?:from|发件人|寄件者|差出人|寄件人|发送时间|傳送時間|寄件日期|發件人)\s*[:：]|on .{1,900}wrote\s*:|在.{1,900}[写寫]道[：:]|--$|sent from my |get outlook for )/i.test(value)) break;
    if (value) lines.push(value);
  }
  return lines.join("\n").slice(0,4000);
}

// Equivalences are intentionally limited to common project vocabulary.
const variants: Record<string,string> = {
  開:"开",報:"报",價:"价",進:"进",狀:"状",態:"态",經:"经",沒:"没",請:"请",時:"时",
  預:"预",計:"计",劃:"划",準:"准",備:"备",將:"将",於:"于",確:"确",認:"认",暫:"暂",
  緩:"缓",現:"现",場:"场",項:"项",發:"发",週:"周",驗:"验",審:"审",畢:"毕",樓:"楼",
  達:"达",後:"后",圖:"图",檔:"档",盤:"盘",見:"见",復:"复",與:"与",隨:"随",單:"单",閱:"阅"
};
function fold(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim()
    .replace(/[\u3400-\u9fff]/g,c=>variants[c] || c);
}
type Entry = {keyword:string;target:string;reviewOnly:boolean};
function normalized(entries: Rule[]): Entry[] {
  return (entries || []).map(r=>({
    keyword:(typeof r === "string" ? r : r?.keyword || "").trim(),
    target:typeof r === "string" ? "" : r?.target?.trim() || "",
    reviewOnly:typeof r !== "string" && r?.reviewOnly === true
  })).filter(r=>!!r.keyword);
}
function includesTerm(text:string, keyword:string) {
  const k = fold(keyword);
  let pos = text.indexOf(k);
  while (k && pos >= 0) {
    const left = /^[a-z0-9_]/.test(k) && /[a-z0-9_]/.test(text.charAt(pos-1));
    const right = /[a-z0-9_]$/.test(k) && /[a-z0-9_]/.test(text.charAt(pos+k.length));
    if (!left && !right) return true;
    pos = text.indexOf(k,pos+1);
  }
  return false;
}
function uniqueStatus(statuses:string[], names:string[]) {
  const accepted = names.map(fold);
  const ids = statuses.map((name,i)=>accepted.includes(fold(name)) ? i : -1).filter(i=>i>=0);
  return ids.length === 1 ? ids[0] : null;
}

// A receipt, a plan and a question are not evidence that work has happened.
// Courtesy phrases are removed only as entire clauses, never as arbitrary prefixes.
function uncertain(text:string) {
  return /[?？]|(?:未|没|不|尚欠|能否|是否|何时|什么时候|预计|计划|准备|将于|待定|取消|请问|延期|如果|尚待|明天|明日|下周|下月|暂缓|暂停|暂时|待批|待复|待确认|拟于|预计|局部|部分|仅完成|进度待|开工日期|完工日期|待验收|暂且|延迟|推迟|撤回|作废|更正|有误|尚有|仍有|停工|假如)|(?:请|要求|安排|等候|等待).{0,15}(?:开工|完工|报价)|\b(?:no|not|never|pending|when|whether|will|would|could|should|please|if|expected|tomorrow|planned|cancelled|canceled|postponed|partly|partially|partial|incomplete|except|unless|awaiting|before|once|until|incorrect|correction|delay|delayed|tentative|hold|paused|proposed|scheduled|disregard|retracted)\b|n['’]t\b/i.test(text);
}

function statements(body:string) {
  const lines = body.split("\n");
  if (lines.length > 1 && /^(?:(?:dear|hi|hello|good (?:morning|afternoon))\b[^.!?;:]{0,60}|各位好|大家好|您好|你好|各位同事)[,!:。]?$/.test(fold(lines[0]))
      && !uncertain(fold(lines[0])) && !/\b(?:work|complete|completed|started|start|quote|quotation)\b/i.test(lines[0])) lines.shift();
  return lines.flatMap(line=>line.split(/[。！!,，；;]|[.](?=\s|$)/))
    .map(fold).filter(Boolean)
    .filter(line=>!(/^(?:(?:please |kindly )?(?:see|find) (?:the )?attached(?: (?:site |progress )?(?:photos?|pictures?|documents?|files?|report|drawings?))?(?: for (?:your )?(?:reference|records))?|thanks|thank you|(?:best |kind )?regards|请查收(?:附件)?|请参阅附件|请查阅附件|(?:现场)?(?:照片|图片|相片|文件)?(?:详)?见附件|附件请查收|谢谢|多谢|供参考)$/.test(line)));
}

const milestones = [
  {
    terms:["报价","quote","quotation","quotation submitted","quote submitted","已报价"],
    columns:["出报价","报价中","Quoting"],
    positive:/^(?:(?:我方|我们)?(?:已|已经)(?:提交|发出|发送)?报价(?:单)?|(?:quote|quotation) (?:has been )?(?:sent|submitted)|(?:i|we) (?:have )?(?:sent|submitted) (?:our |the |a )?(?:quote|quotation))$/
  },
  {
    terms:["开工","已开工","start","started","work started","works started"],
    columns:["开工","Work Started"],
    positive:/^(?:(?:工程|项目|现场|我们|本工程)?(?:今日|今天)?(?:已|已经)(?:正式)?开工(?:了)?|(?:the )?(?:(?:repair|installation|site) )?works? (?:(?:has|have) )?(?:started|commenced)(?: on site)?|(?:we |i )(?:have )?(?:started|commenced) (?:the )?works?(?: on site)?|started)$/
  },
  {
    terms:["完工","已完工","complete","completed","work completed","works completed","work complete"],
    columns:["完工","Completed"],
    positive:/^(?:(?:工程|项目|现场|我们|本工程)?(?:今日|今天)?(?:已|已经)(?:全部)?完工(?:了)?|(?:the )?(?:(?:repair|installation|site) )?works? (?:(?:has been|have been|is|are) )?(?:complete|completed)|(?:we |i )(?:have )?completed (?:the )?works?|completed)$/
  }
];

export function draftMatch(text:string,tpl:MailTemplate, context=text) {
  const readable=fold(text);
  const first=normalized(tpl.keywords).find(r=>includesTerm(readable,r.keyword));
  if (!first) return null;
  // A keyword is a reason to start tracking, not proof of an advanced stage.
  const explicit = first.target || (readable === fold(first.keyword) ? first.keyword : "");
  const target = !explicit || uncertain(fold(context)) ? 0 : uniqueStatus(tpl.statuses,[explicit]) ?? 0;
  return {keyword:first.keyword,target};
}

export function decideReply(raw:string,tpl:MailTemplate,current:number,direction:Direction,exactThread:boolean,hasAttachments=false):Decision {
  const body=authoredBody(raw);
  if (!body) return {action:"skip",reason:"empty"};
  const clauses=statements(body);
  const text=fold(body);
  const lead=(clauses[0] || "").replace(/^(?:进度|状态|status)\s*:\s*/,"").trim();
  // A reference to an attached quotation is weaker than an explicit "quotation submitted".
  const quoteAttached=/^(?:(?:please |kindly )?(?:find|see) (?:attached (?:our |the )?|(?:our |the )?attached )(?:quotation|quote)(?: for (?:your )?(?:review|reference|approval))?|(?:我方)?报价单?(?:详)?见附件|随函附上(?:我方)?报价单?)$/.test(lead);
  const stage=quoteAttached ? milestones[0] : milestones.find(m=>m.positive.test(lead));
  const entries=normalized(tpl.reply_keywords);
  const hits=entries.filter(r=>includesTerm(text,r.keyword));
  const forStage=(r:Entry)=>!!stage?.terms.includes(fold(r.keyword));
  // Aliases apply only if the corresponding rule already exists on this template.
  if (stage) hits.push(...entries.filter(r=>forStage(r) && !hits.includes(r)));
  if (!hits.length) return {action:"skip",reason:"no_match"};
  if (clauses.some((part,i)=>(i!==0 || !quoteAttached) && uncertain(part))) return {action:"skip",reason:"uncertain"};
  const targets=hits.map(rule=>{
    if (rule.target) return uniqueStatus(tpl.statuses,[rule.target]);
    return uniqueStatus(tpl.statuses,[rule.keyword]) ??
      (stage && forStage(rule) ? uniqueStatus(tpl.statuses,stage.columns) : null);
  });
  if (new Set(targets).size !== 1 || (targets[0] === null && hits.length>1)) return {action:"skip",reason:"conflict"};
  const target=targets[0];
  if (target!==null && target<=current) return {action:"skip",reason:"not_forward"};
  const explicit=hits.find(rule=>{
    const k=fold(rule.keyword);
    return forStage(rule) || [k,"已"+k,"已经"+k,"【"+k+"】","["+k+"]"].includes(lead);
  });
  const reason= !exactThread ? "identity" : target===null ? "missing" :
    direction!=="sent" ? "external" : hits.some(r=>r.reviewOnly) ? "restricted" :
    quoteAttached && !hasAttachments ? "attachment" :
    !explicit || clauses.length!==1 ? "phrase" : "sent";
  return {action:reason==="sent"?"auto":"review",keyword:(explicit || hits[0]).keyword,target,reason};
}
