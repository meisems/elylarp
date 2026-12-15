// The browser script (no framework). Three jobs: the theme control with its "streak" transition, the live check
// (streams the server's NDJSON events into the four streaks and the log), and small helpers (copy, board buttons,
// logo fallbacks). Everything works without it except the live view: the form then posts and redirects normally.

export const APP_JS = `
(function(){
"use strict";
var root=document.documentElement;
/* ---------- theme: diagonal streaks rubbed out from the toggle ---------- */
var KEY="ely-theme",MS=700,STEPS=24,SLAT=26,ANGLE=-9*Math.PI/180;
function label(btn){var dark=root.dataset.theme==="dark";btn.setAttribute("aria-label",dark?"Switch to light theme":"Switch to dark theme");}
function apply(t){
  root.dataset.theme=t;
  var fav=document.getElementById("ely-fav");
  if(fav){var u=fav.getAttribute(t==="dark"?"data-dark":"data-light");if(u)fav.setAttribute("href",u);}
  var tc=document.getElementById("ely-tc");
  if(tc)tc.setAttribute("content",t==="dark"?"#121418":"#f2eee6");
  document.querySelectorAll("[data-theme-toggle]").forEach(label);
}
function frames(w,h,ox,oy){
  // Slats run at the mark's streak angle. Each one grows from the point nearest the toggle to both ends; slats further
  // from the toggle start later, and every other slat trails a little. Every frame draws the same number of shapes.
  var tan=Math.tan(ANGLE),span=h+Math.abs(tan)*w,count=Math.ceil(span/SLAT)+2,out=[],ease=function(x){return 1-Math.pow(1-x,3)};
  var top=Math.min(0,-tan*w),far=0,i,k;
  for(i=0;i<count;i++){var c=top+i*SLAT+SLAT/2,cy=c+tan*ox;far=Math.max(far,Math.abs(cy-oy));}
  far=far||1;var reach=Math.hypot(w,h);
  for(k=0;k<=STEPS;k++){var t=k/STEPS,d="";
    for(i=0;i<count;i++){
      var c0=top+i*SLAT+SLAT/2,cy0=c0+tan*ox,t0=Math.abs(cy0-oy)/far*0.42+(i%2)*0.1;
      var f=k===STEPS?1:ease(Math.min(1,Math.max(0,(t-t0)/0.46)));
      var hh=(SLAT/2+0.6)*f,hw=reach*f,x0=ox-hw,x1=ox+hw;
      var y00=c0+tan*x0-hh,y01=c0+tan*x1-hh,y11=c0+tan*x1+hh,y10=c0+tan*x0+hh;
      d+="M"+x0.toFixed(1)+" "+y00.toFixed(1)+"L"+x1.toFixed(1)+" "+y01.toFixed(1)+"L"+x1.toFixed(1)+" "+y11.toFixed(1)+"L"+x0.toFixed(1)+" "+y10.toFixed(1)+"Z";
    }
    out.push("path('"+d+"')");
  }
  return out;
}
function setTheme(t,btn){
  try{localStorage.setItem(KEY,t)}catch(_){}
  if(!document.startViewTransition||matchMedia("(prefers-reduced-motion: reduce)").matches){apply(t);return;}
  var r=btn?btn.getBoundingClientRect():{left:innerWidth/2,top:0,width:0,height:0};
  var f=frames(innerWidth,innerHeight,r.left+r.width/2,r.top+r.height/2);
  var vt=document.startViewTransition(function(){apply(t)});
  vt.ready.then(function(){root.animate({clipPath:f},{duration:MS,easing:"linear",fill:"both",pseudoElement:"::view-transition-new(root)"})}).catch(function(){});
}
document.querySelectorAll("[data-theme-toggle]").forEach(function(btn){label(btn);btn.addEventListener("click",function(){setTheme(root.dataset.theme==="dark"?"light":"dark",btn)})});
try{matchMedia("(prefers-color-scheme: dark)").addEventListener("change",function(e){if(!localStorage.getItem(KEY))apply(e.matches?"dark":"light")})}catch(_){}
var bootEl=document.getElementById("ely-boot");
if(bootEl){
  if(root.dataset.boot==="1"){
    var endBoot=function(){delete root.dataset.boot;if(bootEl.parentNode)bootEl.remove();};
    bootEl.addEventListener("animationend",function(e){if(e.target===bootEl)endBoot();});
    setTimeout(endBoot,1650);
  }else{bootEl.remove();}
}

/* ---------- small helpers ---------- */
document.addEventListener("click",function(e){
  var c=e.target.closest&&e.target.closest("[data-copy]");
  if(c){navigator.clipboard&&navigator.clipboard.writeText(c.getAttribute("data-copy")).then(function(){var o=c.textContent;c.textContent="Copied";setTimeout(function(){c.textContent=o},1400)});}
  var q=e.target.closest&&e.target.closest("[data-check]");
  if(q&&form){e.preventDefault();input.value=q.getAttribute("data-check");form.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"});start();}
});
document.querySelectorAll("img[data-fallback]").forEach(function(img){function swap(){var s=document.createElement("span");s.className=img.className;s.setAttribute("aria-hidden","true");s.textContent=img.getAttribute("data-fallback");img.replaceWith(s)}if(img.complete&&!img.naturalWidth)swap();else img.addEventListener("error",swap)});

/* ---------- quick holder words on the trending board (before any check) ---------- */
var quick=[].slice.call(document.querySelectorAll("[data-quick]"));
if(quick.length&&"IntersectionObserver" in window){
  var qo=new IntersectionObserver(function(entries){entries.forEach(function(en){if(!en.isIntersecting)return;qo.unobserve(en.target);var chip=en.target;
    fetch("/api/quick/"+chip.getAttribute("data-quick")).then(function(r){return r.json()}).then(function(j){if(!j.word){chip.remove();return}chip.textContent=j.word;chip.dataset.tone=j.tone;chip.title="Launchpad holder index, before any check: top 10 non-pool wallets hold "+j.insidersPct.toFixed(1)+"%"}).catch(function(){chip.remove()})})},{rootMargin:"200px"});
  quick.forEach(function(c){qo.observe(c)});
}
/* ---------- "Right now" on a report: live momentum and the move since the check ---------- */
var nowBox=document.querySelector("[data-now]");
if(nowBox){
  var since=parseFloat(nowBox.getAttribute("data-since"));
  fetch("/api/now/"+nowBox.getAttribute("data-now")+(since>0?"?since="+since:"")).then(function(r){return r.json()}).then(function(j){
    var w=nowBox.querySelector("[data-now-word]"),l=nowBox.querySelector("[data-now-line]");
    if(j.momentum){w.hidden=false;w.textContent=j.momentum.word;w.dataset.tone=j.momentum.tone;w.title="Over "+j.momentum.basis+", read just now"}
    if(j.sinceCheck!=null){var pctv=(j.sinceCheck*100);l.hidden=false;l.textContent="Since the check: "+(pctv>=0?"+":"−")+Math.abs(pctv).toFixed(1)+"% (price now, from "+j.market.source+")";l.className="live "+(pctv>=0?"up":"down")}
  }).catch(function(){});
}

/* ---------- the live check ---------- */
var form=document.querySelector("form[data-ask]");if(!form)return;
var input=form.querySelector("input[name=q]"),button=form.querySelector("button[type=submit]"),run=document.querySelector("[data-run]");
var logEl=run.querySelector(".log"),status=run.querySelector("[data-status]"),note=document.querySelector("[data-note]"),actions=run.querySelector(".run-actions");
var screen=run.querySelector("[data-screen]"),screenImg=run.querySelector("[data-screen-img]"),screenUrl=run.querySelector("[data-screen-url]"),creditsEl=document.querySelector("[data-credits]");
var creditsSeen=false;function showCredits(left,of,live){if(live)creditsSeen=true;else if(creditsSeen)return;if(creditsEl)creditsEl.textContent=left+" of "+of+" free checks left today. Opening any report is free."}
fetch("/api/credits").then(function(r){return r.json()}).then(function(j){if(typeof j.left==="number")showCredits(j.left,j.of)}).catch(function(){});
var controller=null,startedAt=0,timer=0;
function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
function line(text,phase){var li=el("li");if(phase){var b=el("b",null,phase+" ");li.appendChild(b)}li.appendChild(document.createTextNode(text));logEl.appendChild(li);logEl.scrollTop=logEl.scrollHeight}
function showNote(text,tone){note.hidden=false;note.textContent=text;note.dataset.tone=tone||""}
function reset(){run.classList.add("on");logEl.textContent="";screen.hidden=true;screenImg.removeAttribute("src");note.hidden=true;note.textContent="";actions.textContent="";run.querySelectorAll(".step").forEach(function(s){s.dataset.state="";s.querySelector(".step-ms").textContent="waiting"});var ch=document.querySelector("[data-choices]");if(ch)ch.remove();}
function tick(){status.textContent="Running · "+((Date.now()-startedAt)/1000).toFixed(1)+" s"}
function busy(on){button.disabled=on;button.textContent=on?"Checking…":"Check";input.setAttribute("aria-busy",on?"true":"false");if(on){startedAt=Date.now();tick();timer=setInterval(tick,200)}else clearInterval(timer)}
function addAction(text,fn,cls){var b=el("button","btn btn-quiet",text);b.type="button";if(cls)b.className+=" "+cls;b.addEventListener("click",fn);actions.appendChild(b);return b}
function choose(options){var box=el("div","choices");box.setAttribute("data-choices","");box.setAttribute("role","group");box.setAttribute("aria-label","Pick a coin");
  options.forEach(function(o){var b=el("button",null,o.label);b.type="button";b.addEventListener("click",function(){input.value=o.value;start()});box.appendChild(b)});form.after(box);box.querySelector("button").focus()}
function onEvent(ev){
  if(ev.t==="phase"){var s=run.querySelector('.step[data-phase="'+ev.phase+'"]');if(s){s.dataset.state=ev.state;s.querySelector(".step-ms").textContent=ev.state==="start"?"running":ev.state==="done"?(ev.ms/1000).toFixed(1)+" s":"failed"}}
  else if(ev.t==="log")line(ev.text,ev.phase);
  else if(ev.t==="agent")line(ev.detail,"agent · "+ev.action);
  else if(ev.t==="frame"){screen.hidden=false;screenImg.src="data:image/jpeg;base64,"+ev.jpeg;screenUrl.textContent=ev.url}
  else if(ev.t==="credits")showCredits(ev.left,ev.of,true);
  else if(ev.t==="note")showNote(ev.text,ev.tone);
  else if(ev.t==="choose"){busy(false);status.textContent="Pick one";showNote(ev.text);actions.textContent="";choose(ev.options)}
  else if(ev.t==="reuse"){line(ev.text);status.textContent="Done";location.assign(ev.url)}
  else if(ev.t==="result"){status.textContent="Done in "+((Date.now()-startedAt)/1000).toFixed(1)+" s";line("Report saved. Opening it…");if(ev.url)location.assign(ev.url)}
  else if(ev.t==="error"){busy(false);status.textContent="Stopped";showNote(ev.message,"bad");actions.textContent="";addAction("Try again",start)}
}
function start(){
  var q=input.value.trim();if(!q){input.focus();return}
  if(controller)controller.abort();controller=new AbortController();
  reset();busy(true);
  var cancel=addAction("Stop watching",function(){controller.abort();busy(false);status.textContent="Stopped watching";showNote("You stopped watching. If the check had started, it still finishes on the server and appears under Recently checked.");cancel.remove();addAction("Check again",start)});
  fetch("/api/check",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({q:q}),signal:controller.signal}).then(function(res){
    if(!res.body||!res.headers.get("content-type")||res.headers.get("content-type").indexOf("ndjson")<0){return res.json().then(function(j){onEvent({t:"error",message:j.error||("The server answered HTTP "+res.status+".")})})}
    var reader=res.body.getReader(),dec=new TextDecoder(),buf="";
    function pump(){return reader.read().then(function(r){if(r.done){if(button.disabled){busy(false)}return}buf+=dec.decode(r.value,{stream:true});var parts=buf.split("\\n");buf=parts.pop();parts.forEach(function(p){if(p.trim()){try{onEvent(JSON.parse(p))}catch(_){}}});return pump()})}
    return pump();
  }).catch(function(err){if(err&&err.name==="AbortError")return;busy(false);status.textContent="Stopped";showNote("The connection dropped before the check finished. Your network or the server may be down.","bad");actions.textContent="";addAction("Try again",start)});
}
form.addEventListener("submit",function(e){e.preventDefault();start()});
var pre=new URLSearchParams(location.search).get("q");if(pre){input.value=pre;start()}
})();
`;
