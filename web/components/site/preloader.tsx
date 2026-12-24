import { LogoDraw } from "./logo";
import "./preloader.css";

/**
 * Covers the page only while it is still loading, once per session. It is hidden in the HTML and
 * shown by its own script, so without JavaScript the page is simply there.
 */
const SCRIPT = `(function(){
var el=document.getElementById("preloader"),key="ekman.loaded";
try{if(sessionStorage.getItem(key))return;sessionStorage.setItem(key,"1")}catch(e){return}
if(document.readyState==="complete")return;
el.hidden=false;
var done=function(){el.dataset.done="";setTimeout(function(){el.hidden=true},240)};
addEventListener("load",done,{once:true});
setTimeout(done,4000);
})()`;

export function Preloader() {
  return (
    <>
      <div id="preloader" className="preloader act-light" hidden suppressHydrationWarning>
        <LogoDraw loop className="h-24 w-24" />
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
