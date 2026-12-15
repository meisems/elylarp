// The Telegram bot, slim: a webhook (no polling, no cron). It answers a coin sent in a private chat, `/check <coin>`
// in a group, or "@bot check <coin>", with the verdicts and a link to the full report. Off until BRAND.telegramBot,
// ELYLARP_TELEGRAM_TOKEN and ELYLARP_TELEGRAM_SECRET all exist. The owner registers the webhook once (see README).

import { BRAND } from "./brand.ts";
import { coinStamp } from "./check/check-result.ts";
import { checkFlow, type Env } from "./index.ts";
import { scoresOf } from "./check/score.ts";
import { CONTRACT, usd, change } from "./web/format.ts";

export const telegramReady = (env: Env) => Boolean(BRAND.telegramBot && env.ELYLARP_TELEGRAM_TOKEN && env.ELYLARP_TELEGRAM_SECRET);
const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

interface TgMessage { message_id: number; chat: { id: number; type: string }; from?: { id: number; is_bot?: boolean }; text?: string; message_thread_id?: number }

async function send(env: Env, chatId: number, text: string, reply?: number, thread?: number) {
  await fetch(`https://api.telegram.org/bot${env.ELYLARP_TELEGRAM_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...(reply ? { reply_parameters: { message_id: reply, allow_sending_without_reply: true } } : {}), ...(thread ? { message_thread_id: thread } : {}) }), signal: AbortSignal.timeout(8000) }).catch(() => undefined);
}

/** The text after the command or mention, or the whole private message; null when the message is not for the bot. */
export function botQuery(message: TgMessage, username: string): string | null {
  const text = (message.text ?? "").trim(); if (!text || message.from?.is_bot) return null;
  const command = new RegExp(`^/(check|scan)(?:@${username})?(?:\\s+|$)`, "i").exec(text);
  if (command) return text.slice(command[0].length).trim();
  const mention = new RegExp(`@${username}\\b[\\s,:]*check\\b`, "i").exec(text);
  if (mention) return text.slice((mention.index ?? 0) + mention[0].length).trim();
  if (/^\/start\b/i.test(text)) return "";
  return message.chat.type === "private" && !text.startsWith("/") ? text : null;
}

export async function handleTelegram(request: Request, env: Env, ctx: ExecutionContext, origin: string): Promise<Response> {
  if (!telegramReady(env)) return new Response("bot off", { status: 404 });
  if (request.headers.get("x-telegram-bot-api-secret-token") !== env.ELYLARP_TELEGRAM_SECRET) return new Response("forbidden", { status: 403 });
  const update = await request.json().catch(() => null) as { message?: TgMessage } | null;
  const message = update?.message; if (!message) return new Response("ok");
  const q = botQuery(message, BRAND.telegramBot!);
  if (q === null) return new Response("ok");
  if (!q) { ctx.waitUntil(send(env, message.chat.id, `Send me an Elysium coin: its 0x address, $TICKER, a launchpad link or an X post. I check its story, holders and contract, and link the full report.\n\n${origin}/docs`, message.message_id, message.message_thread_id)); return new Response("ok"); }
  ctx.waitUntil((async () => {
    let failure = "";
    let choices: string[] = [];
    const done = await checkFlow(env, q, `tg:${message.from?.id ?? message.chat.id}`, "telegram", origin, (event) => {
      if (event.t === "error") failure = event.message;
      if (event.t === "choose") { failure = event.text; choices = event.options.map((option) => `• <code>${escapeHtml(option.value)}</code> ${escapeHtml(option.label)}`); }
    }).catch((error: Error) => { failure = `The check stopped: ${error.message.slice(0, 100)}`; return null; });
    if (!done) { await send(env, message.chat.id, [escapeHtml(failure || "No coin found."), ...choices].join("\n"), message.message_id, message.message_thread_id); return; }
    const r = done.result; const t = r.target!; const sc = scoresOf(r); const m = r.market.status === "ok" ? r.market.value! : null;
    const lines = [
      `<b>$${escapeHtml((t.symbol ?? "?").replace(/^\$+/, ""))}</b> ${escapeHtml(t.name ?? "")} · Elysium`,
      `Story: <b>${sc.story}/100 · ${sc.storyWord}</b>${r.agent?.status === "done" ? " (product used in a browser)" : ""}`,
      `Holders: <b>${sc.holders ?? "—"}${sc.holders !== null ? "/100" : ""} · ${sc.holdersWord}</b>${r.distribution.status === "clear" || r.distribution.status === "flags" ? ` (${r.distribution.holderCount ?? "?"} holders, top 10 ${((r.distribution.topTenBps ?? 0) / 100).toFixed(1)}%)` : ""}`,
      `Total: <b>${sc.total}</b>`,
      r.agent?.status === "done" ? `<i>${escapeHtml(r.agent.summary)}</i>` : "",
      `Contract: <b>${CONTRACT[coinStamp(r).stamp].word}</b>`,
      m ? `Right now: ${usd(m.priceUsd)} (${change(m.change.h24)} 24h), liquidity ${usd(m.liquidityUsd)}` : "",
      "", `${origin}/r/${done.id}`, "<i>Evidence at one moment, not advice.</i>",
    ].filter((line, i, all) => line !== "" || all[i - 1] !== "");
    await send(env, message.chat.id, lines.join("\n"), message.message_id, message.message_thread_id);
  })());
  return new Response("ok");
}
