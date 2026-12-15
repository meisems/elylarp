// Posts the ElyLarp package to a Telegram channel through the Bot API, in POSTS order: logo, banner, pinned intro,
// then the bullposts (sendPhoto). The bot token comes from TELEGRAM_BOT_TOKEN, or from a dotenv file named by TG_ENV_FILE
// (TELEGRAM_BOT_TOKEN=..., optional TELEGRAM_CHAT=@channel). The token is never printed. Receipts go to
// marketing/receipts.json (untracked); posts already recorded there are skipped, so a rerun continues instead of
// posting twice. --edit replaces picture and caption of posts already sent (editMessageMedia).
// The video (marketing/video/elylarp.mp4) is a sendVideo post, pinned.
// Usage: node marketing/telegram.mjs [--dry] [--edit] [--no-video] [id,id,...]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { ROOT } from "./brand.mjs";
import { POSTS } from "./posts.mjs";

const ENV_FILE = process.env.TG_ENV_FILE;
const fileEnv = ENV_FILE && existsSync(ENV_FILE)
  ? Object.fromEntries(readFileSync(ENV_FILE, "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]))
  : {};
const token = process.env.TELEGRAM_BOT_TOKEN || fileEnv.TELEGRAM_BOT_TOKEN;
const chat = process.env.TELEGRAM_CHAT || fileEnv.TELEGRAM_CHAT;
if (!token) throw new Error("No TELEGRAM_BOT_TOKEN in the environment or in the TG_ENV_FILE file.");
if (!chat) throw new Error("No TELEGRAM_CHAT (e.g. @yourchannel) in the environment or in the TG_ENV_FILE file.");
const dry = process.argv.includes("--dry");
const editMode = process.argv.includes("--edit");
const only = process.argv.slice(2).find((a) => !a.startsWith("--"))?.split(",");
const RECEIPTS = ROOT + "marketing/receipts.json";
const receipts = existsSync(RECEIPTS) ? JSON.parse(readFileSync(RECEIPTS, "utf8")) : {};
const save = () => writeFileSync(RECEIPTS, JSON.stringify(receipts, null, 2));
const VIDEO = ROOT + "marketing/video/elylarp.mp4", THUMB = ROOT + "marketing/video/thumb.jpg";
const fileOf = (p) => (p.kind === "video" ? VIDEO : `${ROOT}marketing/exports/${p.id}.jpg`);
const wait = (s) => new Promise((ok) => setTimeout(ok, s * 1000));

async function api(method, body) {
  let res;
  try { res = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", body, signal: AbortSignal.timeout(300_000) }); }
  catch { throw new Error(`Telegram ${method}: network failure. The post may or may not have gone out; check the channel before rerunning.`); }
  const data = await res.json();
  if (!data.ok) {
    if (data.error_code === 429 && data.parameters?.retry_after) return { retryAfter: data.parameters.retry_after };
    throw new Error(`Telegram ${method}: ${data.error_code} ${data.description}`);
  }
  return data.result;
}

const noVideo = process.argv.includes("--no-video");
const list = POSTS.filter((p) => (!only || only.includes(p.id)) && !(noVideo && p.kind === "video"));
for (const p of list) {
  if (!existsSync(fileOf(p))) throw new Error(p.kind === "video" ? "No marketing/video/elylarp.mp4: run the video scripts, or pass --no-video." : `Missing ${fileOf(p)}: run node marketing/render.mjs`);
  if ((p.caption ?? "").length > 1024) throw new Error(`${p.id}: caption is ${p.caption.length} characters; Telegram allows 1024.`);
}

const me = await api("getMe", new URLSearchParams());
const ch = await api("getChat", new URLSearchParams({ chat_id: chat }));
const member = await api("getChatMember", new URLSearchParams({ chat_id: chat, user_id: String(me.id) }));
if (!(member.status === "creator" || (member.status === "administrator" && member.can_post_messages))) throw new Error(`@${me.username} cannot post in ${chat} (status: ${member.status}).`);

if (editMode) {
  for (const p of list) {
    const rec = receipts[p.id];
    if (!rec) continue;
    if (dry) { console.log("would edit", p.id, rec.link); continue; }
    for (let attempt = 0; attempt < 4; attempt++) {
      const form = new FormData();
      form.set("chat_id", chat); form.set("message_id", String(rec.message_id));
      if (p.kind === "video") {
        form.set("media", JSON.stringify({ type: "video", media: "attach://video", caption: p.caption ?? "", width: 1920, height: 1080, supports_streaming: true, ...(existsSync(THUMB) ? { thumbnail: "attach://thumb" } : {}) }));
        form.set("video", new Blob([readFileSync(VIDEO)], { type: "video/mp4" }), "elylarp.mp4");
        if (existsSync(THUMB)) form.set("thumb", new Blob([readFileSync(THUMB)], { type: "image/jpeg" }), "thumb.jpg");
      } else {
        form.set("media", JSON.stringify({ type: "photo", media: "attach://photo", caption: p.caption ?? "" }));
        form.set("photo", new Blob([readFileSync(fileOf(p))], { type: "image/jpeg" }), `${p.id}.jpg`);
      }
      let r;
      try { r = await api("editMessageMedia", form); }
      catch (e) { if (String(e.message).includes("message is not modified")) { console.log("unchanged", p.id); break; } throw e; }
      if (r.retryAfter) { console.log(`rate limited, waiting ${r.retryAfter}s`); await wait(r.retryAfter + 1); continue; }
      rec.editedAt = new Date().toISOString(); save();
      console.log("edited", p.id, rec.link);
      break;
    }
    await wait(3);
  }
}

console.log(`posting ${list.filter((p) => !receipts[p.id]).length} new items as @${me.username} to ${ch.title} (@${ch.username})${dry ? " [dry run]" : ""}`);
for (const p of list) {
  if (receipts[p.id]) { if (!editMode) console.log("skip (already posted)", p.id, receipts[p.id].link); continue; }
  const bytes = readFileSync(fileOf(p));
  if (dry) { console.log("would send", p.id, `${(bytes.length / 1e6).toFixed(2)} MB`, `${(p.caption ?? "").length} chars`); continue; }
  for (let attempt = 0; attempt < 4; attempt++) {
    const form = new FormData();
    form.set("chat_id", chat);
    if (p.caption) form.set("caption", p.caption);
    if (p.kind === "video") {
      form.set("video", new Blob([bytes], { type: "video/mp4" }), "elylarp.mp4");
      form.set("width", "1920"); form.set("height", "1080"); form.set("supports_streaming", "true");
      if (existsSync(THUMB)) form.set("thumbnail", new Blob([readFileSync(THUMB)], { type: "image/jpeg" }), "thumb.jpg");
    } else form.set("photo", new Blob([bytes], { type: "image/jpeg" }), `${p.id}.jpg`);
    const r = await api(p.kind === "video" ? "sendVideo" : "sendPhoto", form);
    if (r.retryAfter) { console.log(`rate limited, waiting ${r.retryAfter}s`); await wait(r.retryAfter + 1); continue; }
    receipts[p.id] = { message_id: r.message_id, link: `https://t.me/${ch.username}/${r.message_id}`, at: new Date().toISOString() };
    save();
    console.log("posted", p.id, receipts[p.id].link);
    if (p.pin) {
      await api("pinChatMessage", new URLSearchParams({ chat_id: chat, message_id: String(r.message_id), disable_notification: "true" }));
      receipts[p.id].pinned = true; save();
      console.log("pinned", p.id);
    }
    break;
  }
  await wait(3.5);
}
