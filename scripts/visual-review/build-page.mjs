#!/usr/bin/env node
/**
 * Builds a local review page for visual screenshot differences.
 * Usage:
 *   node scripts/visual-review/build-page.mjs
 *     the same as below with the page work/review/index.html (the usual call);
 *   node scripts/visual-review/build-page.mjs <out.html>
 *     takes the newest Playwright run under test-results/ that has screenshot differences,
 *     copies its -expected/-actual/-diff PNGs into <out dir>/shots/ and writes the page there;
 *   node scripts/visual-review/build-page.mjs <dir> [out.html]
 *     uses the PNGs found (recursively) in <dir>; default page <dir>/index.html;
 *   --from <dir> names the source folder explicitly (copied like the first form);
 *   --new [out.html] takes the new (untracked) baselines under the repo's __screenshots__ folder, one image per shot.
 * The page links the PNGs relatively, so open it from the same folder tree (file://).
 * Per shot: side by side, one image at a time (tabs), flip (expected <-> actual toggling),
 * overlay slider, and a zoom (fit, 50 %–800 %) with synchronised scrolling of all panes.
 * Keyboard: j/k or →/← next/previous shot, f flip, 1/2/3 expected/actual/diff, +/- zoom, 0 fit,
 * a approve, r reject (both move on to the next shot; ← goes back to comment), c comment panel. Each shot has a comment: text plus pasted (Cmd+V), dropped
 * or chosen screenshots; stored in the browser's IndexedDB per page, so a reload keeps them.
 * "Download review" saves one JSON file (verdicts, comments, images as data URLs);
 * `node scripts/visual-review/extract.mjs <that file> <out dir>` turns it into review.md + PNG files.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, join, relative, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** Where the baselines live: the frontend's page tests, or the monorepo's e2e tests (the same script serves both repos). */
const SHOTS_DIRS = [
  "test/browser/__screenshots__",
  "e2e/tests/__screenshots__",
];
const SHOTS_DIR =
  SHOTS_DIRS.find((d) => existsSync(join(REPO_ROOT, d))) ?? SHOTS_DIRS[0];
/** A prefix that keeps shot names apart: the band folder (`visual-<band>/`), else the spec file. */
const prefixOf = (f) =>
  f.match(/\/visual-([^/]+)\//)?.[1] ??
  f.match(/\/([^/]+?)(?:\.visual)?\.spec\.ts\//)?.[1] ??
  "other";
const VISUAL_CMD = SHOTS_DIR.startsWith("e2e/")
  ? "npm run test:e2e:visual"
  : "npm run test:visual";
const USAGE = `usage:
  node scripts/visual-review/build-page.mjs                          newest run with differences -> work/review/index.html
  node scripts/visual-review/build-page.mjs <out.html>               newest run under test-results/ with screenshot differences
  node scripts/visual-review/build-page.mjs <dir> [out.html]         PNGs found in <dir> (default page: <dir>/index.html)
  node scripts/visual-review/build-page.mjs --from <dir> <out.html>  PNGs from <dir>, copied next to the page
  node scripts/visual-review/build-page.mjs --new [out.html]         new (untracked) baselines -> work/review-new/index.html`;

const fail = (msg) => {
  console.error(`build-page: ${msg}\n\n${USAGE}`);
  process.exit(1);
};

const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
const walk = (d) =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const shotFiles = (d) =>
  walk(d).filter((f) => /-(expected|actual|diff)\.png$/.test(f));

/** The newest test-results/<run>/ folder that holds a -diff.png. */
const newestRunWithDiffs = () => {
  const base = join(REPO_ROOT, "test-results");
  if (!isDir(base)) return null;
  const runs = readdirSync(base)
    .map((n) => join(base, n))
    .filter(isDir)
    .map((d) => ({ d, files: shotFiles(d) }))
    .filter((r) => r.files.some((f) => f.endsWith("-diff.png")))
    .map((r) => ({
      ...r,
      t: Math.max(...r.files.map((f) => statSync(f).mtimeMs)),
    }))
    .sort((a, b) => b.t - a.t);
  return runs[0] ?? null;
};

/** Copies the PNGs of <src> into <outDir>/shots/, keeping their sub-folders. */
const copyShots = (src, files, outDir) => {
  const target = join(outDir, "shots");
  for (const f of files) {
    const to = join(target, relative(src, f));
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(f, to);
  }
  return target;
};

const args = process.argv.slice(2);
if (args.includes("-h") || args.includes("--help")) {
  console.log(USAGE);
  process.exit(0);
}
/** New baselines: untracked PNGs under SHOTS_DIR, copied next to the page; returns the shots folder or null. */
const copyNewBaselines = (page) => {
  // New baselines (untracked PNGs under test/browser/__screenshots__/): there is no expected image, so each is
  // copied as <prefix>__<name>-actual.png (band or spec in the name, because the page keeps verdicts per shot name).
  const listed = execFileSync(
    "git",
    ["ls-files", "--others", "--exclude-standard", "--", SHOTS_DIR],
    { cwd: REPO_ROOT, encoding: "utf8" }
  )
    .split("\n")
    .filter((f) => f.endsWith(".png"));
  if (!listed.length) return null;
  const root = join(dirname(page), "shots");
  mkdirSync(root, { recursive: true });
  for (const f of listed) {
    copyFileSync(
      join(REPO_ROOT, f),
      join(root, `${prefixOf(f)}__${basename(f, ".png")}-actual.png`)
    );
  }
  console.log(`copied ${listed.length} new baselines from ${SHOTS_DIR}`);
  return root;
};

let root;
let out;
const fromAt = args.indexOf("--from");
const newAt = args.indexOf("--new");
if (newAt !== -1) {
  const rest = args.filter((_, i) => i !== newAt);
  out = resolve(rest[0] ?? join(REPO_ROOT, "work/review-new/index.html"));
  root = copyNewBaselines(out);
  if (!root) fail(`no new (untracked) PNGs under ${SHOTS_DIR}`);
} else if (fromAt !== -1) {
  const src = args[fromAt + 1] && resolve(args[fromAt + 1]);
  const rest = args.filter((_, i) => i !== fromAt && i !== fromAt + 1);
  if (!src || !isDir(src)) fail(`--from needs an existing folder`);
  if (!rest[0]) fail("name the page to write, e.g. work/review/index.html");
  out = resolve(rest[0]);
  const files = shotFiles(src);
  if (!files.length) fail(`no -expected/-actual/-diff PNGs in ${src}`);
  root = copyShots(src, files, dirname(out));
  console.log(`copied ${files.length} PNGs from ${src}`);
} else if (args[0] && isDir(resolve(args[0]))) {
  root = resolve(args[0]);
  out = resolve(args[1] ?? join(root, "index.html"));
} else if (!args[0] || args[0].endsWith(".html")) {
  out = resolve(args[0] ?? join(REPO_ROOT, "work/review/index.html"));
  const run = newestRunWithDiffs();
  if (run) {
    root = copyShots(run.d, run.files, dirname(out));
    console.log(
      `copied ${run.files.length} PNGs from ${relative(REPO_ROOT, run.d)}`
    );
  } else {
    // no differences: fall back to the new baselines, if there are any
    root = copyNewBaselines(out);
    if (!root)
      fail(
        `no screenshot differences under test-results/ and no new baselines – run \`${VISUAL_CMD}\` first, or name the folder`
      );
    console.log(
      "no screenshot differences under test-results/; showing the new baselines instead"
    );
  }
} else {
  fail(`${args[0]} is neither a folder nor an .html page`);
}
mkdirSync(dirname(out), { recursive: true });

const shots = new Map();
for (const f of shotFiles(root)) {
  const m = f.match(/^(.*)-(expected|actual|diff)\.png$/);
  const key = m[1];
  const s = shots.get(key) ?? { name: key.split("/").pop(), dir: dirname(f) };
  s[m[2]] = relative(dirname(out), f);
  shots.set(key, s);
}
if (!shots.size) fail(`no -expected/-actual/-diff PNGs in ${root}`);
// The page keeps verdicts and comments per name, and one screenshot name is often shot in several bands: a name that
// occurs more than once gets its band (from Playwright's artifact folder, "...-visual-<band>"), so each shot has its own.
const nameCount = {};
for (const s of shots.values())
  nameCount[s.name] = (nameCount[s.name] ?? 0) + 1;
for (const s of shots.values()) {
  const band = basename(s.dir).match(/.*-visual-([a-z-]+)$/)?.[1]; // the last "-visual-"
  if (nameCount[s.name] > 1 && band) s.name = `${s.name} @${band}`;
}
const list = [...shots.values()].sort((a, b) => a.name.localeCompare(b.name));
const data = JSON.stringify(list);

const html = `<!doctype html><meta charset="utf-8"><title>Visual review (${
  list.length
} shots)</title>
<style>
body{font:14px system-ui,sans-serif;margin:0;background:#f4f4f5}
header{position:sticky;top:0;background:#18181b;color:#fff;padding:8px 12px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;z-index:2}
header button,header select{font:inherit}
#nav{max-width:320px}
.wrap{padding:10px 10px 0}
.views{display:flex;gap:8px}
.pane{flex:1;min-width:0;background:#fff;border:1px solid #ccc}
.pane h3{margin:0;padding:4px 8px;font-size:13px;background:#e4e4e7;display:flex;justify-content:space-between}
.scroll{overflow:auto;height:calc(100vh - 140px - var(--note-h));position:relative}
.scroll img{display:block;image-rendering:pixelated}
.single .pane:not(.on){display:none}
#overlay{position:relative}
#overlay img{position:absolute;left:0;top:0}
.ok{color:#16a34a}.no{color:#dc2626}
kbd{background:#3f3f46;border-radius:3px;padding:0 4px}
:root{--note-h:230px}
#note{height:calc(var(--note-h) - 20px);margin:8px 10px;background:#fff;border:1px solid #ccc;display:flex;gap:8px;padding:8px;box-sizing:border-box}
#note.collapsed{display:none}
#note .main{flex:1;display:flex;flex-direction:column;gap:4px;min-width:0}
#notehead{font-weight:600;font-size:13px}
#note textarea{flex:1;font:inherit;resize:none;padding:6px}
#note .side{width:45%;display:flex;flex-direction:column;gap:6px}
#drop{flex:1;border:2px dashed #a1a1aa;border-radius:6px;overflow:auto;padding:6px;display:flex;gap:6px;flex-wrap:wrap;align-content:flex-start;color:#71717a}
#drop.over{border-color:#2563eb;background:#eff6ff}
#drop figure{margin:0;position:relative}
#drop figure img{height:120px;border:1px solid #ccc;cursor:zoom-in;display:block}
#drop figure button{position:absolute;top:2px;right:2px}
#saved{font-size:12px;color:#71717a}
#big{position:fixed;inset:0;background:#000;display:none;z-index:9;overflow:auto;cursor:zoom-out}
#big img{display:block;margin:20px auto;max-width:none}
#big .bignav{position:fixed;top:50%;transform:translateY(-50%);font:32px system-ui,sans-serif;width:48px;height:72px;border:0;border-radius:6px;background:rgba(255,255,255,.2);color:#fff;cursor:pointer}
#big .bignav:hover{background:rgba(255,255,255,.4)}
#bigprev{left:12px}#bignext{right:12px}
#bigpos{position:fixed;top:8px;left:50%;transform:translateX(-50%);color:#fff;background:rgba(0,0,0,.6);padding:2px 8px;border-radius:4px}
</style>
<header>
 <button id="prev" title="previous shot (←)">‹</button><select id="nav"></select><button id="next" title="next shot (→)">›</button>
 <span id="pos"></span>
 <label>View <select id="mode">
  <option value="side">side by side</option><option value="single">one at a time</option>
  <option value="flip">flip expected ↔ actual</option><option value="overlay">overlay slider</option></select></label>
 <span id="tabs"></span>
 <label>Zoom <select id="zoom"><option value="fit">fit width</option>
  ${[0.5, 1, 1.5, 2, 3, 4, 6, 8]
    .map((z) => `<option value="${z}">${z * 100} %</option>`)
    .join("")}</select></label>
 <label id="flipctl" hidden>every <input id="flipms" type="number" value="700" step="100" style="width:5em"> ms</label>
 <label id="ovctl" hidden>actual <input id="ov" type="range" min="0" max="100" value="50"></label>
 <button id="approve">approve (a)</button><button id="reject">reject (r)</button>
 <span id="verdict"></span>
 <button id="togglenote">comment panel (c)</button>
 <button id="export">Download review</button>
 <span id="count"></span>
 <span style="opacity:.7"><kbd>j</kbd>/<kbd>k</kbd> or <kbd>→</kbd>/<kbd>←</kbd> shot · <kbd>a</kbd>/<kbd>r</kbd> decide and go on · <kbd>+</kbd>/<kbd>-</kbd>/<kbd>0</kbd> zoom · <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> image · <kbd>f</kbd> flip · click an image to open it full size · in a full-size comment image <kbd>←</kbd>/<kbd>→</kbd> loop through the images, <kbd>Esc</kbd> closes</span>
</header>
<div class="wrap"><div id="views" class="views"></div></div>
<div id="note">
 <div class="main"><div id="notehead"></div>
 <textarea id="text" placeholder="Comment for this shot (why rejected, what is wrong, what it should look like). Paste screenshots with Cmd+V here or in the box on the right."></textarea></div>
 <div class="side">
  <div id="drop">Paste (Cmd+V), drop or <label style="text-decoration:underline;cursor:pointer">choose<input id="pick" type="file" accept="image/*" multiple hidden></label> images</div>
  <span id="saved"></span>
 </div>
</div>
<div id="big"><span id="bigpos"></span><button id="bigprev" class="bignav" title="previous image (←)">‹</button><img id="bigimg"><button id="bignext" class="bignav" title="next image (→)">›</button></div>
<script>
const shots=${data};
const REVIEW_ID=${JSON.stringify(out)};
const KINDS=["expected","actual","diff"];
const st={i:0,mode:"side",zoom:"fit",tab:"actual",timer:null,rec:{},big:-1};
const $=id=>document.getElementById(id);
shots.forEach((s,i)=>$("nav").add(new Option((i+1)+". "+s.name,i)));

// storage: IndexedDB (pasted screenshots are too big for localStorage), one record per shot
let db;
function openDb(){return new Promise((res,rej)=>{const r=indexedDB.open("visual-review:"+REVIEW_ID,1);r.onupgradeneeded=()=>r.result.createObjectStore("shots");r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function tx(mode){return db.transaction("shots",mode).objectStore("shots")}
function loadAll(){return new Promise(res=>{const out={};const c=tx("readonly").openCursor();c.onsuccess=()=>{const cur=c.result;if(cur){out[cur.key]=cur.value;cur.continue()}else res(out)}})}
let saveTimer;
function persist(name){const r=st.rec[name];tx("readwrite").put(r,name);$("saved").textContent="saved "+new Date().toLocaleTimeString();updateCount()}
function rec(){const n=shots[st.i].name;return st.rec[n]||(st.rec[n]={verdict:null,text:"",images:[]})}
function labelOf(i){const s=shots[i],r=st.rec[s.name];const v=r&&r.verdict==="approve"?"✓ ":r&&r.verdict==="reject"?"✗ ":"· ";const c=r&&(r.text.trim()||r.images.length)?" 💬":"";return v+(i+1)+". "+s.name+c}
function updateNav(){[...$("nav").options].forEach((o,i)=>{o.text=labelOf(i)})}
function updateCount(){updateNav();const v=Object.values(st.rec);$("count").textContent=v.filter(r=>r.verdict==="approve").length+" approved · "+v.filter(r=>r.verdict==="reject").length+" rejected · "+(shots.length-v.filter(r=>r.verdict).length)+" open"}

function scale(img){if(st.zoom==="fit"){img.style.width="100%"}else{img.style.width=(img.naturalWidth*st.zoom)+"px"}}
function syncScroll(els){els.forEach(a=>a.addEventListener("scroll",()=>{els.forEach(b=>{if(b!==a){b.scrollTop=a.scrollTop;b.scrollLeft=a.scrollLeft}})}))}
function pane(kind,src,on){return '<div class="pane'+(on?' on':'')+'"><h3>'+kind+' <a href="'+src+'" target="_blank">open full size</a></h3><div class="scroll"><a href="'+src+'" target="_blank"><img src="'+src+'"></a></div></div>'}
function renderNote(){const r=rec();$("notehead").textContent="Comment for "+(st.i+1)+". "+shots[st.i].name;$("text").value=r.text;const d=$("drop");d.querySelectorAll("figure").forEach(f=>f.remove());
 r.images.forEach((src,k)=>{const f=document.createElement("figure");f.innerHTML='<img src="'+src+'"><button title="remove">×</button>';
  f.querySelector("img").onclick=()=>openBig(k);
  f.querySelector("button").onclick=()=>{r.images.splice(k,1);persist(shots[st.i].name);renderNote()};d.appendChild(f)});}
// full-size view of the comment images; ← / → and the buttons loop through the images of the current shot
function openBig(k){const imgs=rec().images;if(!imgs.length)return;st.big=(k+imgs.length)%imgs.length;
 // the previous image is blanked to black until the next one has loaded, so a stale image never shows
 const img=$("bigimg"),src=imgs[st.big];if(img.getAttribute("src")!==src){img.style.visibility="hidden";img.onload=()=>{img.style.visibility="visible"};img.src=src}
 $("bigpos").textContent=(st.big+1)+" / "+imgs.length;$("bigprev").hidden=$("bignext").hidden=imgs.length<2;$("big").style.display="block";$("big").scrollTop=0}
function closeBig(){st.big=-1;$("big").style.display="none"}
function render(){
 clearInterval(st.timer);const s=shots[st.i];$("nav").value=st.i;$("pos").textContent=(st.i+1)+" / "+shots.length;
 const v=$("views");v.className="views"+(st.mode==="single"?" single":"");
 $("flipctl").hidden=st.mode!=="flip";$("ovctl").hidden=st.mode!=="overlay";
 $("tabs").innerHTML=st.mode==="single"?KINDS.map(k=>'<button data-k="'+k+'"'+(k===st.tab?' style="font-weight:bold"':'')+'>'+k+'</button>').join(""):"";
 if(st.mode==="side"||st.mode==="single"){v.innerHTML=KINDS.filter(k=>s[k]).map(k=>pane(k,s[k],k===st.tab)).join("");}
 else if(st.mode==="flip"){v.innerHTML=pane("expected",s.expected,true);
  let show=0;const img=v.querySelector("img"),h=v.querySelector("h3");
  st.timer=setInterval(()=>{show^=1;img.src=show?s.actual:s.expected;h.firstChild.textContent=show?"actual ":"expected ";},+$("flipms").value||700);}
 else{v.innerHTML='<div class="pane on" style="flex:1"><h3>overlay: left of the line expected, right of it actual</h3><div class="scroll"><div id="overlay"><img id="oe" src="'+s.expected+'"><img id="oa" src="'+s.actual+'"></div></div></div>';
  const oa=$("oa"),oe=$("oe");const clip=()=>{oa.style.clipPath="inset(0 0 0 "+$("ov").value+"%)"};clip();$("ov").oninput=clip;
  oe.onload=()=>{$("overlay").style.height=oe.getBoundingClientRect().height+"px"};}
 v.querySelectorAll("img").forEach(img=>{if(img.complete)scale(img);img.onload=((o)=>function(){scale(this);o&&o.call(this)})(img.onload);});
 syncScroll([...v.querySelectorAll(".scroll")]);
 const d=rec().verdict;$("verdict").innerHTML=d?(d==="approve"?'<b class="ok">approved</b>':'<b class="no">rejected</b>'):"undecided";
 $("tabs").querySelectorAll("button").forEach(b=>b.onclick=()=>{st.tab=b.dataset.k;render()});
 renderNote();
}
function go(n){st.i=(n+shots.length)%shots.length;render()}
function zoomStep(dir){const zs=["fit","0.5","1","1.5","2","3","4","6","8"];let i=zs.indexOf(String(st.zoom));i=Math.max(0,Math.min(zs.length-1,i+dir));st.zoom=zs[i]==="fit"?"fit":+zs[i];$("zoom").value=zs[i];document.querySelectorAll("#views img").forEach(scale);if(st.mode==="overlay")$("overlay").style.height=$("oe").getBoundingClientRect().height+"px"}
function setNote(open){$("note").classList.toggle("collapsed",!open);document.documentElement.style.setProperty("--note-h",open?"230px":"0px")}
// a decision moves on to the next shot (the last shot stays); go back with ← to comment on a rejected one
function decide(v){rec().verdict=v;persist(shots[st.i].name);if(st.i<shots.length-1)go(st.i+1);else render()}
function addFiles(files){const r=rec(),name=shots[st.i].name;[...files].filter(f=>f.type.startsWith("image/")).forEach(f=>{const fr=new FileReader();fr.onload=()=>{r.images.push(fr.result);persist(name);renderNote()};fr.readAsDataURL(f)})}
function pasteHandler(e){const files=[...(e.clipboardData?.items||[])].filter(i=>i.kind==="file"&&i.type.startsWith("image/")).map(i=>i.getAsFile());if(files.length){e.preventDefault();addFiles(files)}}
$("text").addEventListener("input",()=>{rec().text=$("text").value;clearTimeout(saveTimer);const n=shots[st.i].name;saveTimer=setTimeout(()=>persist(n),300)});
$("text").addEventListener("paste",pasteHandler);
document.addEventListener("paste",e=>{if(e.target!==$("text"))pasteHandler(e)});
const dr=$("drop");dr.addEventListener("dragover",e=>{e.preventDefault();dr.classList.add("over")});dr.addEventListener("dragleave",()=>dr.classList.remove("over"));
dr.addEventListener("drop",e=>{e.preventDefault();dr.classList.remove("over");addFiles(e.dataTransfer.files)});
$("pick").onchange=e=>{addFiles(e.target.files);e.target.value=""};
$("big").onclick=closeBig;
$("bigprev").onclick=e=>{e.stopPropagation();openBig(st.big-1)};$("bignext").onclick=e=>{e.stopPropagation();openBig(st.big+1)};
$("prev").onclick=()=>go(st.i-1);$("next").onclick=()=>go(st.i+1);
$("nav").onchange=e=>go(+e.target.value);
$("mode").onchange=e=>{st.mode=e.target.value;render()};
$("zoom").onchange=e=>{st.zoom=e.target.value==="fit"?"fit":+e.target.value;render()};
$("flipms").onchange=render;
$("approve").onclick=()=>decide("approve");$("reject").onclick=()=>decide("reject");
$("togglenote").onclick=()=>setNote($("note").classList.contains("collapsed"));
$("export").onclick=()=>{
 const review={page:REVIEW_ID,exported:new Date().toISOString(),shots:shots.map(s=>({name:s.name,expected:s.expected,actual:s.actual,diff:s.diff,...(st.rec[s.name]||{verdict:null,text:"",images:[]})}))};
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(review)],{type:"application/json"}));
 a.download="visual-review-"+new Date().toISOString().slice(0,16).replace(/[:T]/g,"-")+".json";a.click();};
document.addEventListener("keydown",e=>{if(["INPUT","SELECT","TEXTAREA"].includes(e.target.tagName))return;
 if(st.big>=0){if(e.metaKey||e.ctrlKey||e.altKey)return;e.preventDefault();
  if(e.key==="Escape")closeBig();else if(e.key==="ArrowRight"||e.key==="j")openBig(st.big+1);else if(e.key==="ArrowLeft"||e.key==="k")openBig(st.big-1);return}
 const k=e.key;if(("jk+=-0f123arc".includes(k)||k==="ArrowRight"||k==="ArrowLeft")&&!e.metaKey&&!e.ctrlKey&&!e.altKey)e.preventDefault();else return;
 if(k==="j"||k==="ArrowRight")go(st.i+1);else if(k==="k"||k==="ArrowLeft")go(st.i-1);else if(k==="+"||k==="=")zoomStep(1);else if(k==="-")zoomStep(-1);
 else if(k==="0"){st.zoom="fit";$("zoom").value="fit";render()}else if(k==="f"){st.mode=st.mode==="flip"?"side":"flip";$("mode").value=st.mode;render()}
 else if("123".includes(k)){st.mode="single";$("mode").value="single";st.tab=KINDS[+k-1];render()}else if(k==="a")decide("approve");else if(k==="r")decide("reject");
 else if(k==="c")setNote($("note").classList.contains("collapsed"));});
openDb().then(d=>{db=d;return loadAll()}).then(all=>{st.rec=all;updateCount();render()});
</script>`;
writeFileSync(out, html);
console.log(
  `visual review page (${list.length} shots) – open in your browser:\n  file://${out}`
);
