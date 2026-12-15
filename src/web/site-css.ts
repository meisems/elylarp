// ElyLarp's stylesheet: "touchstone". Bone paper and basalt ink; the check itself happens on a dark slab (the stone)
// in both themes, and each verdict is a streak in one of four mineral colours: gold (holds up), ochre (half there),
// ash (just talk), oxide (larp). System font stacks only: no font downloads, nothing to block first paint.

import { HERO } from "./images.ts";

export const SITE_CSS = `
:root{color-scheme:light;--paper:#f2eee6;--paper-2:#e9e3d7;--ink:#1c1e22;--ink-2:#53565e;--line:#d3cbbb;--stone:#1f2228;--stone-2:#2a2e35;--stone-ink:#ece6da;--stone-dim:#a29d92;
--bg-glow:radial-gradient(80rem 36rem at 18% -4%,rgba(168,120,28,.08),transparent 65%),radial-gradient(60rem 30rem at 88% 12%,rgba(211,203,187,.35),transparent 65%);
--boot-slab:#1c1f26;--boot-slab-edge:#363b46;--boot-shadow:rgba(28,30,34,.18);--boot-streak:#e3b653;--boot-glint:#fae196;--boot-glow:rgba(168,120,28,.12);
--gold:#a8781c;--ochre:#b8651e;--ash:#7b7e85;--oxide:#b23f27;--verd:#2b7a6e;--focus:#2f62c9;
--s-gold:#e3b653;--s-ochre:#e08b3e;--s-ash:#8e9198;--s-oxide:#e2694c;--s-verd:#5fbfae;
--serif:"Iowan Old Style","Palatino Linotype","Book Antiqua",Palatino,Georgia,serif;--sans:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;--mono:ui-monospace,"Cascadia Mono","SF Mono",Menlo,Consolas,monospace;
--r:10px;--pad:clamp(1rem,4vw,2.25rem);--w:72rem}
:root[data-theme="dark"] .stone{border-color:#2f333b}
:root[data-theme="dark"]{color-scheme:dark;--paper:#121418;--paper-2:#191c21;--ink:#ebe6dc;--ink-2:#a5a197;--line:#2c3037;--stone:#0b0c0f;--stone-2:#16181c;
--bg-glow:radial-gradient(80rem 36rem at 18% -4%,rgba(224,180,80,.07),transparent 65%),radial-gradient(60rem 30rem at 88% 12%,rgba(42,46,53,.42),transparent 65%);
--boot-slab:#ebe5d8;--boot-slab-edge:#c7beaa;--boot-shadow:rgba(0,0,0,.45);--boot-streak:#c78e1e;--boot-glint:#f5cf6b;--boot-glow:rgba(224,180,80,.10);
--gold:#e0b450;--ochre:#e08b3e;--ash:#8e9198;--oxide:#e4694d;--verd:#5fbfae;--focus:#8fb0ff}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;overflow-x:clip;min-height:100dvh;display:flex;flex-direction:column;background:var(--bg-glow),var(--paper);color:var(--ink);font:400 1rem/1.55 var(--sans);padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
main{flex:1;width:100%;max-width:var(--w);margin:0 auto;padding:0 var(--pad) 3rem;outline:none}
a{color:inherit;text-decoration-thickness:1px;text-underline-offset:.18em}a:hover{text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px;border-radius:4px}
.skip{position:absolute;left:.75rem;top:-4rem;z-index:9;background:var(--ink);color:var(--paper);padding:.6rem .9rem;border-radius:6px}.skip:focus{top:.75rem}
h1,h2,h3{font-family:var(--serif);font-weight:600;line-height:1.15;letter-spacing:-.01em;margin:0}
code,.mono{font-family:var(--mono);font-size:.92em}
.mark-wrap{display:inline-flex;flex:none;align-items:center}
.mark{display:inline-block;flex:none;vertical-align:middle;object-fit:contain}
.mark-dark{display:none}
:root[data-theme="dark"] .mark-light{display:none}
:root[data-theme="dark"] .mark-dark{display:inline-block}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
/* boot: assay rub touchstone intro on / */
.boot{display:none}
html.js[data-boot="1"] .boot{position:fixed;inset:0;z-index:50;display:grid;place-items:center;pointer-events:none;background:radial-gradient(circle at 50% 44%,var(--boot-glow),transparent 58%),repeating-linear-gradient(-9deg,transparent 0 7px,rgba(128,128,128,.024) 7px 8px),var(--paper);color:var(--ink);clip-path:polygon(0% 0%,100% 0%,100% 100%,0% 100%);animation:boot-exit .44s cubic-bezier(.7,0,.22,1) .96s both}
.boot-core{display:grid;justify-items:center;gap:.55rem;padding:1.5rem;animation:boot-core-fade .3s ease-out .96s both}
.boot-stone-wrap{width:min(14rem,58vw)}
.boot-stage{display:block;width:100%;height:auto;overflow:visible}
.boot-axis{stroke:var(--line);stroke-width:1;stroke-dasharray:3 4;opacity:0;animation:boot-axis-in .35s ease-out .05s both}
.boot-slab-g{transform-box:view-box;transform-origin:120px 80px;animation:boot-slab-in .36s cubic-bezier(.2,.85,.28,1) both}
.boot-slab-shadow{fill:var(--boot-shadow)}
.boot-slab{fill:var(--boot-slab)}
.boot-slab-rim{fill:none;stroke:var(--boot-slab-edge);stroke-width:1.4}
.boot-streak-ghost{fill:none;stroke:var(--boot-slab-edge);stroke-width:8;stroke-linecap:round;opacity:.35}
.boot-streak{fill:none;stroke:var(--boot-streak);stroke-width:8.5;stroke-linecap:round;stroke-dasharray:100;stroke-dashoffset:100;animation:boot-rub .5s cubic-bezier(.25,.85,.25,1) .22s both}
.boot-glint{fill:none;stroke:var(--boot-glint);stroke-width:2.4;stroke-linecap:round;stroke-dasharray:100;stroke-dashoffset:100;opacity:.85;animation:boot-rub .44s cubic-bezier(.25,.85,.25,1) .28s both}
.boot-spark{fill:var(--boot-glint);opacity:0;transform-box:fill-box;transform-origin:center}
.sp1{animation:boot-spark-up .48s ease-out .30s both}
.sp2{animation:boot-spark-dn .46s ease-out .36s both}
.sp3{animation:boot-spark-up .50s ease-out .42s both}
.sp4{animation:boot-spark-dn .44s ease-out .48s both}
.sp5{animation:boot-spark-up .46s ease-out .54s both}
.sp6{animation:boot-spark-up .42s ease-out .58s both}
.boot-title,.boot-sub{overflow:hidden}
.boot-word{display:inline-block;font:600 clamp(1.7rem,4vw,2.3rem)/1.05 var(--serif);letter-spacing:-.015em;animation:boot-rise .38s cubic-bezier(.2,.85,.25,1) .48s both}
.boot-word i{font-style:italic;font-weight:500;color:var(--gold)}
.boot-meta{display:inline-flex;align-items:center;gap:.45rem;font:600 .74rem/1.2 var(--mono);letter-spacing:.09em;color:var(--ink-2);animation:boot-rise .36s cubic-bezier(.2,.85,.25,1) .58s both}
.boot-dot{width:6px;height:6px;border-radius:50%;background:var(--gold)}
@keyframes boot-axis-in{0%{opacity:0}100%{opacity:.75}}
@keyframes boot-slab-in{0%{opacity:0;transform:translateY(14px) rotate(-15deg) scale(.86)}100%{opacity:1;transform:translateY(0) rotate(-9deg) scale(1)}}
@keyframes boot-rub{0%{stroke-dashoffset:100}100%{stroke-dashoffset:0}}
@keyframes boot-spark-up{0%{opacity:0;transform:translate(0,0) scale(.4)}25%{opacity:1;transform:translate(4px,-5px) scale(1.15)}100%{opacity:0;transform:translate(14px,-15px) scale(.2)}}
@keyframes boot-spark-dn{0%{opacity:0;transform:translate(0,0) scale(.4)}25%{opacity:1;transform:translate(5px,4px) scale(1.1)}100%{opacity:0;transform:translate(15px,11px) scale(.2)}}
@keyframes boot-rise{0%{opacity:0;transform:translateY(105%)}100%{opacity:1;transform:translateY(0)}}
@keyframes boot-core-fade{0%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.97)}}
@keyframes boot-exit{0%{clip-path:polygon(0% 0%,100% 0%,100% 100%,0% 100%)}100%{clip-path:polygon(0% 0%,100% 0%,100% -18%,0% 0%)}}
/* header */
.top{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:1rem;max-width:var(--w);width:100%;margin:0 auto;padding:.7rem var(--pad);background:color-mix(in srgb,var(--paper) 92%,transparent);backdrop-filter:blur(6px);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:.55rem;text-decoration:none;min-height:44px}.word{font:600 1.32rem/1 var(--serif);letter-spacing:-.01em}.word i{font-style:italic;font-weight:500;color:var(--gold)}
.nav{display:flex;gap:.25rem;margin-left:auto}.nav a{display:inline-flex;align-items:center;min-height:44px;padding:0 .7rem;border-radius:8px;text-decoration:none;color:var(--ink-2);font-weight:550}.nav a:hover{color:var(--ink);background:var(--paper-2)}.nav a[aria-current="page"]{color:var(--ink);box-shadow:inset 0 -2px 0 var(--gold)}
.theme{width:44px;height:44px;display:grid;place-items:center;border:1px solid var(--line);border-radius:50%;background:transparent;color:var(--ink);cursor:pointer;perspective:120px}
.theme-flip{transform-origin:13px 13px;transition:transform .5s cubic-bezier(.3,.7,.2,1)}.theme-face{fill:var(--paper-2);stroke:var(--ink);stroke-width:1.4}.theme-half{fill:var(--stone)}
:root[data-theme="dark"] .theme-flip{transform:rotate(180deg)}:root[data-theme="dark"] .theme-face{fill:var(--stone);stroke:var(--ink-2)}:root[data-theme="dark"] .theme-half{fill:var(--ink)}
@media (max-width:30rem){.nav a{padding:0 .5rem}.word{font-size:1.15rem}.top{gap:.4rem}}
::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}
/* home */
.lead{display:grid;gap:1.5rem;grid-template-columns:minmax(0,1fr);padding:clamp(1.5rem,5vw,3.5rem) 0 1.5rem}
@media (min-width:60rem){.lead{grid-template-columns:minmax(0,5fr) minmax(0,6fr);align-items:start}}
/* hero: theme-sensitive band of touchstone behind the headline and the stone (AI render, see images.ts) */
.lead{position:relative;isolation:isolate;--ink:#1c1e22;--ink-2:#474a52;--gold:#9a6b14;--ochre:#ae5c18;--ash:#686b73;color:var(--ink);padding-bottom:clamp(1.5rem,5vw,3.5rem)}
.lead::before{content:"";position:absolute;z-index:-1;inset:0 auto 0 50%;width:100vw;transform:translateX(-50%);background:linear-gradient(180deg,rgba(242,238,230,.82),rgba(242,238,230,.58)),#e8e2d5 url(${HERO.light.small}) 78% 50%/cover no-repeat}
@media (min-width:60rem){.lead::before{background:linear-gradient(90deg,rgba(242,238,230,.92) 0,rgba(242,238,230,.64) 44%,rgba(242,238,230,.08) 84%),#e8e2d5 url(${HERO.light.large}) 100% 50%/cover no-repeat}}
@media (prefers-reduced-data:reduce){.lead::before{background:var(--paper-2)}}
.lead .stone{border-color:#2d313a;background:rgba(22,24,29,.94);box-shadow:0 18px 42px -18px rgba(24,22,18,.35),0 1px 0 rgba(255,255,255,.06) inset}
:root[data-theme="dark"] .lead{--ink:var(--stone-ink);--ink-2:#c3bdb1;--gold:var(--s-gold);--ochre:var(--s-ochre);--ash:var(--s-ash)}
:root[data-theme="dark"] .lead::before{background:linear-gradient(180deg,rgba(9,10,12,.72),rgba(9,10,12,.55)),#0d0e11 url(${HERO.dark.small}) 78% 50%/cover no-repeat}
@media (min-width:60rem){:root[data-theme="dark"] .lead::before{background:linear-gradient(90deg,rgba(9,10,12,.82) 0,rgba(9,10,12,.55) 42%,rgba(9,10,12,.05) 80%),#0d0e11 url(${HERO.dark.large}) 100% 50%/cover no-repeat}}
@media (prefers-reduced-data:reduce){:root[data-theme="dark"] .lead::before{background:#0d0e11}}
:root[data-theme="dark"] .lead .stone{border-color:#2f333b;background:rgba(11,12,15,.9);box-shadow:0 1px 0 rgba(255,255,255,.04) inset}
.lead h1{font-size:clamp(2rem,5.4vw,3.6rem)}.lead h1 em{font-style:italic;color:var(--gold)}
.lead>div:first-child>p{color:var(--ink-2);max-width:34rem;margin:.9rem 0 0;font-size:1.06rem}
.asks{list-style:none;margin:1.2rem 0 0;padding:0;display:grid;gap:.45rem}.asks li{display:flex;gap:.6rem;align-items:baseline}.asks b{font-family:var(--serif);font-weight:600}.asks span{color:var(--ink-2)}
.asks svg{flex:none;transform:translateY(2px)}
/* the stone: where checks run */
.stone{--ink:var(--stone-ink);--ink-2:var(--stone-dim);background:var(--stone);color:var(--stone-ink);border-radius:var(--r);padding:clamp(1rem,3vw,1.5rem);border:1px solid #000;box-shadow:0 1px 0 rgba(255,255,255,.04) inset;position:relative;overflow:hidden}
.stone::before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.5;background:repeating-linear-gradient(-9deg,transparent 0 7px,rgba(255,255,255,.018) 7px 8px)}
.stone>*{position:relative}
.stone label{display:block;font:600 .8rem/1 var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--stone-dim);margin-bottom:.6rem}
.ask{display:flex;gap:.5rem;flex-wrap:wrap}
.ask input{flex:1 1 16rem;min-width:0;min-height:48px;padding:.7rem .85rem;border-radius:8px;border:1px solid #3a3f48;background:var(--stone-2);color:var(--stone-ink);font:500 1rem/1.3 var(--mono)}
.ask input::placeholder{color:#7d7a73}.ask input:focus{border-color:var(--s-gold);outline:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--s-gold) 35%,transparent)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.45rem;min-height:48px;padding:0 1.2rem;border-radius:8px;border:1px solid transparent;font:650 1rem/1 var(--sans);cursor:pointer;text-decoration:none}
.btn-rub{background:var(--s-gold);color:#1a1408}.btn-rub:hover{background:#f0c565}.btn-rub[disabled]{opacity:.6;cursor:progress}
.btn-quiet{background:transparent;border-color:currentColor;color:inherit;min-height:44px;padding:0 .9rem;font-weight:600}
.hint{margin:.65rem 0 0;color:var(--stone-dim);font-size:.88rem}
.note{margin:.8rem 0 0;padding:.6rem .75rem;border-radius:8px;background:var(--stone-2);color:var(--stone-ink);font-size:.92rem}.note[data-tone="bad"]{box-shadow:inset 3px 0 0 var(--s-oxide)}
.choices{display:flex;flex-wrap:wrap;gap:.4rem;margin-top:.6rem}.choices button{min-height:44px;border-radius:8px;border:1px solid #3a3f48;background:var(--stone-2);color:var(--stone-ink);padding:0 .8rem;font:500 .9rem var(--mono);cursor:pointer}
/* live run: one streak per step */
.run{margin-top:1.1rem;display:none}.run.on{display:block}
.run-head{display:flex;justify-content:space-between;align-items:center;gap:.6rem;font:600 .8rem/1.2 var(--mono);color:var(--stone-dim);text-transform:uppercase;letter-spacing:.06em}
.steps{list-style:none;margin:.6rem 0 0;padding:0;display:grid;gap:.55rem}
.step{display:grid;grid-template-columns:7.5rem minmax(0,1fr) auto;gap:.6rem;align-items:center}
@media (max-width:34rem){.step{grid-template-columns:minmax(0,1fr) auto}.step .streak{grid-column:1/-1;order:3}}
.step-name{font-weight:600;font-size:.93rem}.step-ms{font:500 .8rem var(--mono);color:var(--stone-dim);min-width:4.5rem;text-align:right}
.streak{display:block;width:100%;height:16px}.streak path{fill:none;stroke-linecap:round;stroke-width:9;stroke:#3a3f48;stroke-dasharray:1 0}
.streak .rub{stroke:var(--s-gold);stroke-dasharray:var(--len,300);stroke-dashoffset:var(--len,300);opacity:0}
.step[data-state="start"] .rub{opacity:.85;animation:rub 1.6s cubic-bezier(.45,.1,.3,1) infinite}
.step[data-state="done"] .rub{opacity:1;stroke-dashoffset:0;transition:stroke-dashoffset .35s ease-out}
.step[data-state="failed"] .rub{opacity:1;stroke-dashoffset:0;stroke:var(--s-oxide)}
@keyframes rub{0%{stroke-dashoffset:var(--len,300)}70%{stroke-dashoffset:0}100%{stroke-dashoffset:0;opacity:.25}}
.log{list-style:none;margin:.9rem 0 0;padding:.7rem .8rem;max-height:15rem;overflow:auto;border-radius:8px;background:var(--stone-2);font:400 .84rem/1.5 var(--mono);color:#cfc9bd}
.log:empty{display:none}.log li{padding:.12rem 0}.log li b{color:var(--s-gold);font-weight:500}
.run-actions{display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.8rem}
/* sections */
.sec{margin-top:2.6rem}.sec-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:.4rem 1rem;border-bottom:1px solid var(--line);padding-bottom:.5rem}
.sec-head h2{font-size:1.55rem}.sec-head p{margin:0;color:var(--ink-2);font-size:.9rem}
/* board */
.board{list-style:none;margin:0;padding:0}
.row{display:grid;grid-template-columns:2.4rem minmax(0,1.6fr) repeat(3,minmax(0,.8fr)) minmax(8.5rem,auto);gap:.4rem .9rem;align-items:center;padding:.7rem 0;border-bottom:1px solid var(--line)}
.row .logo{width:2.4rem;height:2.4rem;border-radius:50%;background:var(--paper-2);object-fit:cover;display:grid;place-items:center;font:700 .85rem var(--serif);color:var(--ink-2)}
.coin{min-width:0}.coin b{display:block;font-family:var(--serif);font-size:1.08rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.coin span{display:block;color:var(--ink-2);font-size:.85rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fig{font:500 .9rem var(--mono);text-align:right;white-space:nowrap}.fig small{display:block;font:400 .75rem var(--sans);color:var(--ink-2)}
.up{color:var(--verd)}.down{color:var(--oxide)}
.row .act{justify-self:end}
.row-head{padding:.4rem 0;font:600 .74rem/1 var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--ink-2)}.row-head .fig{font:inherit}
@media (max-width:48rem){.row{grid-template-columns:2.4rem minmax(0,1fr) auto}.row .fig{display:none}.row .fig.keep{display:block;grid-column:2;text-align:left}.row .act{grid-row:1/3;grid-column:3}.row-head{display:none}}
/* chips: a short streak with the verdict word */
.chip{display:inline-flex;align-items:center;gap:.4rem;min-height:30px;padding:0 .6rem 0 .5rem;border-radius:999px;border:1px solid var(--line);font:600 .82rem/1 var(--sans);white-space:nowrap;text-decoration:none;background:var(--paper)}
.chip::before{content:"";width:1rem;height:.42rem;border-radius:4px;transform:rotate(-9deg);background:var(--ash)}
.chip[data-tone="good"]::before{background:var(--gold)}.chip[data-tone="mid"]::before{background:var(--ochre)}.chip[data-tone="bad"]::before{background:var(--oxide)}
a.chip:hover{border-color:var(--ink-2)}
.chips{display:flex;flex-wrap:wrap;gap:.35rem;justify-content:flex-end}
.btn-check{min-height:40px;padding:0 .9rem;border-radius:8px;border:1px solid var(--ink);background:transparent;color:var(--ink);font:600 .88rem var(--sans);cursor:pointer}.btn-check:hover{background:var(--ink);color:var(--paper)}
.recent{list-style:none;margin:.8rem 0 0;padding:0;display:flex;flex-wrap:wrap;gap:.5rem}
.empty{color:var(--ink-2);padding:1rem 0}
.src{color:var(--ink-2);font-size:.85rem;margin-top:.6rem}
/* report */
.slip{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.4rem 1rem;align-items:center;padding:clamp(1.4rem,4vw,2.4rem) 0 1.2rem;border-bottom:1px solid var(--line)}
.slip .logo{width:3.6rem;height:3.6rem;border-radius:50%;background:var(--paper-2);object-fit:cover;display:grid;place-items:center;font:700 1.2rem var(--serif)}
.slip h1{font-size:clamp(1.7rem,4.5vw,2.6rem)}.slip h1 span{color:var(--ink-2);font-weight:500}
.meta{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.3rem 1rem;color:var(--ink-2);font-size:.88rem}.meta code{color:var(--ink)}
.copy{border:0;background:none;color:var(--ink-2);cursor:pointer;font:inherit;text-decoration:underline;padding:0;min-height:24px}
.verdicts{display:grid;gap:.75rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));margin-top:1.4rem}
.v{border:1px solid var(--line);border-radius:var(--r);padding:1rem 1.05rem;background:var(--paper)}
.v h2{font:600 .78rem/1 var(--mono);text-transform:uppercase;letter-spacing:.07em;color:var(--ink-2)}
.v .say{display:flex;align-items:center;gap:.6rem;margin:.6rem 0 .35rem;font:600 1.6rem/1.1 var(--serif)}
.v .say svg{flex:none}.v p{margin:0;color:var(--ink-2);font-size:.9rem}
.plain{margin:1.4rem 0 0;font:400 1.15rem/1.55 var(--serif);max-width:52rem}
.flist{list-style:none;margin:.9rem 0 0;padding:0;display:grid;gap:.5rem}
.flist li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.7rem;align-items:start;padding:.6rem .7rem;border-radius:8px;background:var(--paper-2)}
.stamp{display:inline-block;padding:.22rem .45rem;border:1.5px solid currentColor;border-radius:4px;font:700 .68rem/1 var(--mono);letter-spacing:.06em;text-transform:uppercase;transform:rotate(-3deg);white-space:nowrap}
.stamp[data-tone="good"]{color:var(--gold)}.stamp[data-tone="mid"]{color:var(--ochre)}.stamp[data-tone="bad"]{color:var(--oxide)}.stamp[data-tone="none"]{color:var(--ash)}
.claims{display:grid;gap:.8rem;margin-top:1rem}
.claim{border:1px solid var(--line);border-radius:var(--r);padding:.9rem 1rem}
.claim-top{display:flex;gap:.7rem;align-items:center;flex-wrap:wrap}.claim-top b{font-family:var(--serif);font-size:1.05rem}
.claim blockquote{margin:.6rem 0;padding:.1rem 0 .1rem .8rem;border-left:3px solid var(--line);color:var(--ink-2);font-style:italic;overflow-wrap:anywhere}
.claim dl{display:grid;grid-template-columns:minmax(0,7rem) minmax(0,1fr);gap:.25rem .8rem;margin:.4rem 0 0;font-size:.9rem}.claim dt{color:var(--ink-2)}.claim dd{margin:0;overflow-wrap:anywhere}
@media (max-width:30rem){.claim dl{grid-template-columns:minmax(0,1fr)}.claim dt{margin-top:.3rem}}
.holders{width:100%;border-collapse:collapse;margin-top:.8rem;font-size:.9rem}.holders th,.holders td{padding:.45rem .4rem;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle}.holders th{font:600 .74rem var(--mono);text-transform:uppercase;letter-spacing:.05em;color:var(--ink-2)}
.holders td.n{text-align:right;font-family:var(--mono);white-space:nowrap}.holders .bar{width:100%;min-width:4rem;height:10px}.holders .bar rect.track{fill:var(--paper-2)}.holders .bar rect.fill{fill:var(--gold)}.holders .bar rect.fill.flag{fill:var(--oxide)}
.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}.scroll:focus-visible{outline-offset:4px}
.kv{display:grid;grid-template-columns:minmax(0,11rem) minmax(0,1fr);gap:.35rem 1rem;margin:.8rem 0 0;font-size:.93rem}.kv dt{color:var(--ink-2)}.kv dd{margin:0;overflow-wrap:anywhere}
@media (max-width:34rem){.kv{grid-template-columns:minmax(0,1fr)}.kv dt{margin-top:.4rem}}
.market{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr));gap:.6rem;margin-top:.8rem}.market div{border:1px solid var(--line);border-radius:8px;padding:.6rem .7rem}.market b{display:block;font:600 1.1rem var(--mono)}.market span{color:var(--ink-2);font-size:.8rem}
.trail{list-style:none;margin:.8rem 0 0;padding:0;font:400 .85rem/1.55 var(--mono);color:var(--ink-2)}.trail li{padding:.15rem 0;overflow-wrap:anywhere}
details.more{margin-top:1rem;border-top:1px solid var(--line);padding-top:.6rem}details.more summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600}
/* docs */
.docs{display:grid;gap:2rem;grid-template-columns:minmax(0,1fr);padding-top:2rem}@media (min-width:56rem){.docs{grid-template-columns:13rem minmax(0,1fr)}}
.docs nav ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.2rem}@media (min-width:56rem){.docs nav ul{flex-direction:column;position:sticky;top:5rem}}
.docs nav a{display:flex;align-items:center;min-height:44px;padding:0 .7rem;border-radius:8px;text-decoration:none;color:var(--ink-2)}.docs nav a[aria-current="page"]{color:var(--ink);background:var(--paper-2);box-shadow:inset 3px 0 0 var(--gold)}
.prose{max-width:46rem}.prose h1{font-size:clamp(1.8rem,4vw,2.4rem);margin-bottom:.8rem}.prose h2{font-size:1.35rem;margin:2rem 0 .5rem}.prose p,.prose li{color:var(--ink)}.prose li{margin:.3rem 0}
.prose table{border-collapse:collapse;width:100%;font-size:.92rem;margin:.8rem 0}.prose th,.prose td{border-bottom:1px solid var(--line);padding:.45rem .4rem;text-align:left;vertical-align:top}
/* footer */
.foot{border-top:1px solid var(--line);max-width:var(--w);width:100%;margin:0 auto;padding:1.2rem var(--pad) 2rem;color:var(--ink-2);font-size:.88rem}.foot p{margin:.3rem 0;display:flex;flex-wrap:wrap;align-items:center;gap:.35rem}.social{gap:1rem!important}
/* scores: a rubbed streak as long as the score, in the word's colour */
.score{display:inline-flex;align-items:center;gap:.45rem;vertical-align:middle}.score b{font:700 1rem/1 var(--mono);min-width:1.8rem;text-align:right}
.score svg{width:3.6rem;height:.55rem;transform:rotate(-4deg)}.score .track{fill:var(--line)}.score .fill{fill:var(--ash)}
.score[data-tone="good"] .fill{fill:var(--gold)}.score[data-tone="mid"] .fill{fill:var(--ochre)}.score[data-tone="bad"] .fill{fill:var(--oxide)}
.v .say{flex-wrap:wrap}.v .say .w{white-space:nowrap}.v .say .score b{font-size:1.6rem;min-width:2.4rem}.v .say .score svg{width:3rem}.v small{display:block;margin-top:.35rem;font-size:.8rem}
.totalbar{display:grid;grid-template-columns:auto minmax(0,1fr);gap:1rem;align-items:center;margin-top:1.4rem;padding:1rem 1.1rem;border-radius:var(--r);background:var(--stone);color:var(--stone-ink)}
.total-n{font:700 clamp(2.4rem,7vw,3.4rem)/1 var(--mono);color:var(--s-gold);min-width:4.2rem;text-align:center}
.totalbar b{font:600 .78rem/1.2 var(--mono);text-transform:uppercase;letter-spacing:.06em;color:var(--stone-dim)}.totalbar p{margin:.3rem 0 0;font:400 1.08rem/1.45 var(--serif)}
.live{margin:.3rem 0 0;font:600 .9rem/1.3 var(--mono)}.up{color:var(--verd)}.down{color:var(--oxide)}
.sub{margin:1.2rem 0 0;font-size:1.1rem}.more-link{margin:.8rem 0 0}
/* the investigator's screen, inside the stone */
.screen{margin:.9rem 0 0;border-radius:8px;overflow:hidden;border:1px solid #3a3f48;background:#0b0c0f}
.screen-bar{display:flex;align-items:center;gap:.35rem;padding:.35rem .55rem;background:var(--stone-2)}.screen-bar span{width:.5rem;height:.5rem;border-radius:50%;background:#4a4f58}
.screen-bar code{margin-left:.4rem;color:var(--stone-dim);font-size:.75rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.screen img{display:block;width:100%;height:auto;aspect-ratio:1180/760;object-fit:cover;object-position:top}
.chip.quick{font-weight:500}.chips-link{display:flex;gap:.35rem;text-decoration:none}
/* the board of checked coins */
.board-page .sec-head h1{font-size:clamp(1.7rem,4vw,2.3rem)}
.tabs{display:flex;flex-wrap:wrap;gap:.3rem;margin:1rem 0 .4rem}.tabs a{min-height:44px;display:inline-flex;align-items:center;padding:0 .9rem;border:1px solid var(--line);border-radius:999px;text-decoration:none;font-weight:600}
.tabs a[aria-current]{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.filters{display:flex;flex-wrap:wrap;gap:.6rem;align-items:flex-end;margin:.6rem 0}.filters label{display:grid;gap:.2rem;font-size:.78rem;color:var(--ink-2)}.filters .grow{flex:1 1 15rem}
.filters input,.filters select{min-height:44px;padding:0 .6rem;border:1px solid var(--line);border-radius:8px;background:var(--paper);color:var(--ink);font:inherit;font-size:.95rem;width:100%}
.views{margin:.2rem 0 .8rem;font-size:.88rem;color:var(--ink-2)}.views a[aria-current]{font-weight:700;color:var(--ink)}
.board-grid{display:grid;gap:1.6rem;grid-template-columns:minmax(0,1fr)}@media (min-width:64rem){.board-grid{grid-template-columns:minmax(0,1fr) 17rem}}
table.checks{border-collapse:collapse;width:100%;min-width:40rem;font-size:.92rem}.checks th{font:600 .72rem/1.2 var(--mono);text-transform:uppercase;letter-spacing:.05em;color:var(--ink-2);text-align:left;padding:.5rem .4rem;border-bottom:1px solid var(--line)}
.checks td{padding:.55rem .4rem;border-bottom:1px solid var(--line);vertical-align:middle}.checks .n{text-align:right;font-family:var(--mono)}.checks .chip{margin-left:.3rem}
.coinlink{display:flex;align-items:center;gap:.6rem;text-decoration:none}.coinlink span{display:grid}.coinlink small{color:var(--ink-2);max-width:12rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.coinlink .logo,.card .logo{width:2.2rem;height:2.2rem;border-radius:50%;background:var(--paper-2);object-fit:cover;display:grid;place-items:center;font:700 .8rem var(--serif);color:var(--ink-2);flex:none}
.inv{font:600 .68rem/1 var(--mono);text-transform:uppercase;color:var(--verd);margin-left:.3rem}
.cards{list-style:none;margin:0;padding:0;display:grid;gap:.75rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,16rem),1fr))}
.card{display:grid;gap:.5rem;height:100%;padding:.9rem;border:1px solid var(--line);border-radius:var(--r);text-decoration:none;background:var(--paper)}.card:hover{border-color:var(--ink-2)}
.card-top{display:flex;align-items:center;gap:.6rem}.card-top>span:nth-child(2){display:grid;flex:1;min-width:0}.card-top small{color:var(--ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.card .total{font:700 1.5rem/1 var(--mono)}.card-row{display:grid;grid-template-columns:4.2rem auto minmax(0,1fr);gap:.5rem;align-items:center;font-size:.85rem;color:var(--ink-2)}
.card .word{font-weight:600;color:var(--ink)}.card-sum{font:400 .9rem/1.4 var(--serif)}.card-foot{font-size:.78rem;color:var(--ink-2)}
.side section+section{margin-top:1.6rem}.side h2{font-size:1.1rem;margin-bottom:.5rem}
.mini{list-style:none;margin:0;padding:0;display:grid;gap:.35rem}.mini li{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .6rem;padding:.4rem 0;border-bottom:1px solid var(--line);font-size:.9rem}.mini li>span{color:var(--ink-2);font-family:var(--mono);font-size:.82rem}.mini small{color:var(--oxide)}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important}.boot{display:none!important}.step[data-state="start"] .rub{opacity:.85;stroke-dashoffset:calc(var(--len,300) * .5)}}
`;
