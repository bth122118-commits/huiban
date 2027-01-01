// Local, in-memory PostgREST test double. No credentials or network.
const ts = require("typescript"), fs = require("node:fs"), path = require("node:path");
const root = path.resolve(__dirname, "..");
function load(file, overrides = {}, cache = {}) {
  if (cache[file]) return cache[file];
  const exports = cache[file] = {};
  const source = fs.readFileSync(file, "utf8");
  const code = ts.transpileModule(source, {compilerOptions: {target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS}}).outputText;
  function resolve(name) {
    if (overrides[name]) return overrides[name];
    if (name.startsWith(".") || name.startsWith("@/")) {
      const p = name.startsWith("@/") ? path.join(root, name.slice(2)) : path.resolve(path.dirname(file), name);
      return load(p + ".ts", overrides, cache);
    }
    return require(name);
  }
  new Function("exports","require",code)(exports,resolve);
  return exports;
}
function fixture() {
  const tpl={id:"tpl",workspace_id:"w",lang:"zh",statuses:["发现问题","出报价","等承办商报价","开工","完工","交发票"],
    keywords:["地盘","报价","开工","完工","发票","承办商"],reply_keywords:["报价","开工","完工"],
    categories:["一般"],handler_matrix:[[null,"sales",null,"ext:施工队","inspector","accounts"]]};
  const account={workspace_id:"w",template_id:"tpl",provider_account_id:"acct"};
  const tables={templates:[tpl],tasks:[],task_events:[],inbox_items:[],webhook_log:[],email_accounts:[account]};
  let seq=0;
  const db={from(table) {
    const rows=tables[table], filters=[];
    if(!rows) throw Error(table);
    let op="select",value,limit=1e6,one=false;
    return {
      select(){return this}, eq(k,v){filters.push(row=>row[k]===v);return this},
      in(k,v){filters.push(row=>v.includes(row[k]));return this},
      is(k,v){filters.push(row=>(row[k]??null)===v);return this},
      ilike(k,v){filters.push(row=>row[k]?.toLowerCase().includes(v.toLowerCase().replace(/%/g,"")));return this},
      limit(n){limit=n;return this}, maybeSingle(){one=true;return this},single(){one=true;return this},
      insert(v){op="insert";value=v;return this},update(v){op="update";value=v;return this},
      then(ok,fail){
        try{
          let found=rows.filter(r=>filters.every(f=>f(r))).slice(0,limit);
          if(op==="insert"){
            if(value.id && rows.some(r=>r.id===value.id))return ok({data:null,error:{code:"23505"}});
            const row={id:"id"+(++seq), ...value}; rows.push(row);found=[row];
          }
          if(op==="update")found.forEach(row=>Object.assign(row,value));
          if(one&&found.length>1)return ok({data:null,error:{code:"PGRST116"}});
          ok({data:structuredClone(one?found[0]??null:found),error:null});
        }catch(e){fail(e)}
      }
    };
  }};
  const api=load(path.join(root,"app/api/inbox/route.ts"),{
    "@/lib/supabase":{...load(path.join(root,"lib/supabase.ts")),getAdminClient:()=>db},
    "@/lib/api-auth":{authorize:async()=>({userId:"owner"})}
  });
  const {ingestMessage}=load(path.join(root,"lib/email-ingest.ts"));
  const receive=(msg={})=>ingestMessage(db,account,{messageId:"<root@demo>",inReplyTo:null,references:null,subject:"地盘 A 栋水管",body:"请检查",from:"client@example.test",direction:"received",...msg});
  const reply=(body,over={})=>receive({messageId:"<r"+(++seq)+"@demo>",inReplyTo:"<root@demo>",subject:"Re: 地盘 A 栋水管",direction:"sent",from:"me@example.test",body,...over});
  const act=async(item,action="apply",extra={})=>{const r=await api.POST({json:async()=>({id:item.id,action,...extra})});return {status:r.status,...await r.json()}};
  const create=async(msg)=>{await receive(msg);return (await act(tables.inbox_items.at(-1))).task};
  return {db,tables,tpl,account,receive,reply,act,create};
}
module.exports={fixture,load,root};
