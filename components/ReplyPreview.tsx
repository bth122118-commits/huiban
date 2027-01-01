"use client";
import { useState } from "react";
import { t, type Lang } from "@/lib/i18n";
import { decideReply, type Rule } from "@/lib/mail-rules";

export default function ReplyPreview({lang,statuses,rules}:{lang:Lang;statuses:string[];rules:Rule[]}) {
  const [sent,setSent] = useState(true);
  const [exact,setExact] = useState(true);
  const [attachment,setAttachment] = useState(false);
  const [idx,setIdx] = useState(0);
  const [text,setText] = useState("");
  const current = statuses[idx] ? idx : 0;
  const result = decideReply(text,{statuses,keywords:[],reply_keywords:rules},current,sent?"sent":"received",exact,attachment);
  return <section style={{fontSize:13,lineHeight:1.6}}>
    <p style={{color:"var(--muted)"}}>{t(lang,"previewHint")}</p>
    <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8}}>
      <select className="select" aria-label={t(lang,"mail")} value={sent?"sent":"received"} onChange={e=>setSent(e.target.value==="sent")}>
        <option value="sent">{t(lang,"sentReply")}</option>
        <option value="received">{t(lang,"receivedReply")}</option>
      </select>
      <select className="select" aria-label={t(lang,"currentStage")} value={current} onChange={e=>setIdx(Number(e.target.value))}>
        {statuses.map((s,i)=><option key={i} value={i}>{s}</option>)}
      </select>
    </div>
    <label style={{display:"flex",gap:6,marginBottom:8,alignItems:"center"}}><input type="checkbox" checked={exact} onChange={e=>setExact(e.target.checked)}/>{t(lang,"exactThread")}</label>
    <label style={{display:"flex",gap:6,marginBottom:8,alignItems:"center"}}><input type="checkbox" checked={attachment} onChange={e=>setAttachment(e.target.checked)}/>{t(lang,"hasAttachment")}</label>
    <textarea className="input" rows={3} style={{height:"auto",width:"100%"}} value={text} placeholder={t(lang,"previewBody")} onChange={e=>setText(e.target.value)}/>
    <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBlock:6}}>
      {rules.map((r,i)=>{
        const k=typeof r==="string"?r:r.keyword;
        return <button type="button" className="small-btn" key={i} onClick={()=>setText(k)}>{k}</button>;
      })}
      {!rules.length && t(lang,"noKw")}
    </div>
    <output aria-live="polite" style={{display:"block",padding:10,borderRadius:8,background:"rgba(115,135,145,.09)"}}>
      {result.action==="skip" ? t(lang,"noMove")+" · "+t(lang,"skip_"+result.reason) :
      <><b>{t(lang,result.action==="auto"?"mailAuto":"review")}</b> · {statuses[current]} → {result.target===null?t(lang,"chooseTarget"):statuses[result.target]}
        <br/>{t(lang,"hit")}「{result.keyword}」 · {t(lang,"why_"+result.reason)}</>}
    </output>
  </section>;
}
