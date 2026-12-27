import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "汇办",
  description: "任务追踪 SaaS",
  icons: { icon: "/favicon.png" },
};

const LANG_SCRIPT =
  '(function(){function n(t){t=String(t||"").toLowerCase();return t.indexOf("zh")===0?"zh":t.indexOf("en")===0?"en":null}var l=null,q=null,s=null;try{q=n(new URLSearchParams(location.search).get("lang"))}catch(e){}if(!q){try{s=n(localStorage.getItem("lang"))}catch(e){}}l=q||s;if(!l){var p=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||""];for(var i=0;i<p.length;i++){var h=n(p[i]);if(h){l=h;break}}}if(l)document.documentElement.lang=l==="zh"?"zh-CN":"en"})();';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LANG_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
