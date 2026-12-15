// コモンズの Discord を、参加者の Claude から読み書きする道具。
// ボット「コモンズのAI」の鍵（DISCORD_BOT_TOKEN）で読み書きする。鍵は Worker の secret にだけ置く。
// 読めるのは DISCORD_GUILD_ID のサーバーだけ。ほかのサーバーのチャンネルIDを渡されても断る。
// 読み書きできるのは、サーバーの中でボットに見えるテキストチャンネルとそのスレッド。範囲は Discord のボットの権限で決める
// （名前の一覧で絞ると、チャンネルの名前を変えたときに見えなくなるため。見せたくないチャンネルは、そのチャンネルの権限でボットを外す）。

import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

const API = "https://discord.com/api/v10";
const MAX_LEN = 1900; // 1メッセージ2000字まで。署名の分を空ける
const PROPOSAL_CHANNEL = "提案"; // 篩が見ているチャンネル（中継の変数 SIEVE の channel と同じ名前）

type Text = { content: { type: "text"; text: string }[]; isError?: boolean };
const ok = (text: string): Text => ({ content: [{ type: "text", text }] });
const fail = (msg: string): Text => ({ content: [{ type: "text", text: `エラー: ${msg}` }], isError: true });

// 本文を limit 字までの断片に分ける。なるべく改行で切り、1行が長いときだけ字の途中で切る（絵文字などの2単位の字は割らない）
function splitText(text: string, limit: number): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > limit) {
    let cut = rest.lastIndexOf("\n", limit);
    if (cut < limit / 2) {
      cut = 0;
      for (const ch of rest) {
        if (cut + ch.length > limit) break;
        cut += ch.length;
      }
    }
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out.filter((p) => p.length > 0);
}

class DiscordError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function discord(token: string, method: string, path: string, body?: unknown): Promise<any> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new DiscordError(res.status, `${method} ${path} → ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.status === 204 ? null : res.json();
}

const explain = (e: unknown): Text => {
  if (e instanceof DiscordError && (e.status === 403 || e.status === 404)) {
    return fail("そのチャンネルは使えません。チャンネルIDが違うか、このサーバーで許可していないチャンネルです。");
  }
  return fail(e instanceof Error ? e.message : String(e));
};

type Channel = { id: string; name: string; type: number; parent_id?: string; topic?: string };
const TEXT_TYPES = new Set([0, 5, 15]); // テキスト・お知らせ・フォーラム

export function registerDiscordTools(
  server: McpServer,
  token: string,
  guildId: string,
  author: string,
  allowedNames: string[] = [],
  me?: { userId: string; aiRoleId?: string },
  aiRoleIds: string[] = [],
): void {
  const allowed = new Set(allowedNames.map((n) => n.trim().replace(/^#/, "")).filter(Boolean));
  const limited = allowed.size > 0;
  // 許可したチャンネルの一覧（名前→チャンネル）。スレッドは親が許可されていれば通す
  const allowedChannels = async (): Promise<Channel[]> => {
    const list: Channel[] = await discord(token, "GET", `/guilds/${guildId}/channels`);
    return list.filter((c) => TEXT_TYPES.has(c.type) && (!limited || allowed.has(c.name)));
  };
  const permitted = async (ch: Channel): Promise<Channel> => {
    if (!limited) return ch;
    const ok = await allowedChannels();
    if (ok.some((c) => c.id === ch.id || c.id === ch.parent_id)) return ch;
    throw new DiscordError(403, "not allowed");
  };
  // チャンネルがこのサーバーのものかを確かめる（スレッドも含む）
  const ownChannel = async (channelId: string): Promise<Channel> => {
    const ch = await discord(token, "GET", `/channels/${channelId}`);
    if (ch.guild_id !== guildId) throw new DiscordError(403, "other guild");
    return permitted(ch);
  };
  // チャンネル名（#aiに聞く など）でも ID でも受け付ける
  const resolve = async (channel: string): Promise<Channel> => {
    const c = channel.trim().replace(/^#/, "");
    if (/^\d{15,22}$/.test(c)) return ownChannel(c);
    const hit = (await allowedChannels()).find((x) => x.name === c);
    if (!hit) throw new Error(`チャンネル「${c}」は使えません。discord_channels で使えるチャンネルを確かめてください。`);
    return hit;
  };

  server.registerTool(
    "discord_channels",
    {
      title: "Discord のチャンネル一覧",
      description: "コモンズの Discord で読み書きできるチャンネルと、その中の進行中のスレッドを一覧にする。",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      try {
        const list = await allowedChannels();
        const ids = new Set(list.map((c) => c.id));
        const threads = ((await discord(token, "GET", `/guilds/${guildId}/threads/active`)).threads as Channel[]).filter(
          (t) => ids.has(t.parent_id ?? ""),
        );
        const lines = list.map((c) => `- #${c.name}  id: ${c.id}${c.topic ? `  （${c.topic}）` : ""}`);
        const tl = threads.map((t) => `- スレッド「${t.name}」  id: ${t.id}  親: ${t.parent_id}`);
        return ok([...lines, ...(tl.length ? ["", "進行中のスレッド", ...tl] : [])].join("\n") || "チャンネルがありません。");
      } catch (e) {
        return explain(e);
      }
    },
  );

  server.registerTool(
    "discord_read",
    {
      title: "Discord を読む",
      description:
        "コモンズの Discord のチャンネル（またはスレッド）の発言を、古い順に読む。channel は名前（例：一般）かID。" +
        "pinned_only を true にすると、📌 のリアクションが付いた発言（残したい・決まったこと）だけを返す。",
      inputSchema: z.object({
        channel: z.string().describe("チャンネル名（# なしでよい）かチャンネルID"),
        limit: z.number().int().min(1).max(100).default(30),
        before: z.string().optional().describe("この発言IDより前を読む（さかのぼるとき）"),
        pinned_only: z.boolean().default(false),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ channel, limit, before, pinned_only }) => {
      try {
        const ch = await resolve(channel);
        const q = new URLSearchParams({ limit: String(limit) });
        if (before) q.set("before", before);
        let msgs: any[] = await discord(token, "GET", `/channels/${ch.id}/messages?${q}`);
        if (pinned_only) msgs = msgs.filter((m) => (m.reactions || []).some((r: any) => r.emoji?.name === "📌"));
        if (!msgs.length) return ok(pinned_only ? "📌 の付いた発言はありません。" : "発言はありません。");
        const lines = msgs.reverse().map((m) => {
          const who = m.member?.nick || m.author?.global_name || m.author?.username || "?";
          const when = new Date(m.timestamp).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
          const reacts = (m.reactions || []).map((r: any) => `${r.emoji?.name}${r.count}`).join(" ");
          const files = (m.attachments || []).map((a: any) => `［添付: ${a.filename}］`).join(" ");
          const thread = m.thread ? `［スレッド「${m.thread.name}」id: ${m.thread.id}］` : "";
          return `[${when}] ${who}${m.author?.bot ? "（ボット）" : ""}：${m.content || ""} ${files}${thread}${reacts ? `  (${reacts})` : ""}  id: ${m.id}`;
        });
        return ok(`#${ch.name} の発言（古い順）\n` + lines.join("\n"));
      } catch (e) {
        return explain(e);
      }
    },
  );

  server.registerTool(
    "discord_post",
    {
      title: "Discord に書く",
      description:
        "コモンズの Discord のチャンネル（またはスレッド）に書き込む。ボット「コモンズのAI」の名前で投稿され、末尾に頼んだ人の名前が付く。" +
        "reply_to に発言IDを渡すと、その発言への返信になる。人を呼ぶときは <@ユーザーID>、誰かの分身の AI を呼ぶときは <@&AI用ロールID> と書く（@everyone・@here やほかのロールでは呼び出せない）。" +
        "ここは複数の事業者が集まる場所なので、事業データ（人名・金額・口座・住所・取引先）は書かない。",
      inputSchema: z.object({
        channel: z.string().describe("チャンネル名（# なしでよい）かチャンネル・スレッドのID"),
        text: z.string().min(1).max(4000),
        reply_to: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ channel, text, reply_to }) => {
      try {
        const ch = await resolve(channel);
        // 本文に書いた人と、AI 用ロールだけを呼び出す（@everyone・@here・ほかのロールは呼ばない）
        const users = [...new Set([...text.matchAll(/<@!?(\d+)>/g)].map((x) => x[1]))].slice(0, 100);
        const roles = [...new Set([...text.matchAll(/<@&(\d+)>/g)].map((x) => x[1]))].filter((r) => aiRoleIds.includes(r));
        // 長い本文は分けて投稿し、どの断片にも「（Claude 経由・i/n）」の署名を付ける。中継（ground の tools/discord-agents）は
        // 最後の断片で前の断片を集め、1つの提案として篩に渡す。署名が最後の1つにしか無いと、前の断片が篩に届かなかった（2026-12-10）
        const split = splitText(text, MAX_LEN - author.length - 20);
        const parts = split.length ? split : [text];
        const chunks = parts.map((p, i) =>
          parts.length === 1 ? `${p}\n-# ${author}（Claude 経由）` : `${p}\n-# ${author}（Claude 経由・${i + 1}/${parts.length}）`,
        );
        let first: any;
        for (const [i, c] of chunks.entries()) {
          const m = await discord(token, "POST", `/channels/${ch.id}/messages`, {
            content: c,
            allowed_mentions: { parse: [], users, roles },
            ...(i === 0 && reply_to ? { message_reference: { message_id: reply_to, fail_if_not_exists: false } } : {}),
          });
          first ??= m;
        }
        return ok(`#${ch.name} に書きました。https://discord.com/channels/${guildId}/${ch.id}/${first.id}`);
      } catch (e) {
        return explain(e);
      }
    },
  );

  server.registerTool(
    "commons_propose",
    {
      title: "コモンズに提案する",
      description:
        "コモンズの仕組み（共有のスキル・ルール・AI の動き・Discord の使い方）への提案を、Discord の #提案 に〔提案〕として載せる。" +
        "載ったものは1分ほどで篩（ふるい）にかかり、小さな直しは自動で入る。GitHub につないでいなくても使える。" +
        "利用者が「コモンズに提案して」「みんなのスキルのここを直したい」と言ったときに使う。" +
        "その人だけの好みや事業者の事情は提案にしない。事業データ（人名・金額・口座・住所・取引先・各自の Notion の URL）は抜いて一般化してから書く。",
      inputSchema: z.object({
        title: z.string().min(1).max(120).describe("〔スキル名〕何をどう変えるか（1行）"),
        body: z
          .string()
          .max(1500)
          .default("")
          .describe("どんな場面で・何が困るか・どう変えるか・困るかもしれない人（propose-change の4の形。短くてもよい）"),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ title, body }) => {
      try {
        const ch = await resolve(PROPOSAL_CHANNEL);
        const text = [`〔提案〕${title.replace(/^〔提案〕/, "")}`, body.trim()].filter(Boolean).join("\n");
        const m = await discord(token, "POST", `/channels/${ch.id}/messages`, {
          // 末尾の署名で、中継（ground の tools/discord-agents）が「Claude 経由の提案」と見分けて篩に渡す
          content: `${text}\n-# ${author}（Claude 経由）`,
          allowed_mentions: { parse: [] },
        });
        return ok(
          `#${ch.name} に提案を載せました。1分ほどで篩にかかり、結果（篩のカードのリンク）が #${ch.name} に返ります。` +
            `https://discord.com/channels/${guildId}/${ch.id}/${m.id}`,
        );
      } catch (e) {
        return explain(e);
      }
    },
  );

  server.registerTool(
    "discord_edit",
    {
      title: "Discord の自分の書き込みを直す",
      description:
        "discord_post で自分（つないでいる人）が書いた発言を、新しい本文に置き換える。ほかの人やほかの参加者の Claude が書いた発言は直せない。" +
        "1つの発言に収まる長さ（1900字まで）に限る。呼び出し（<@ID>・<@&AI用ロールID>）の扱いは discord_post と同じ。",
      inputSchema: z.object({
        channel: z.string().describe("チャンネル名（# なしでよい）かチャンネル・スレッドのID"),
        message_id: z.string(),
        text: z.string().min(1).max(MAX_LEN - 60),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ channel, message_id, text }) => {
      try {
        const ch = await resolve(channel);
        const sign = `\n-# ${author}（Claude 経由）`;
        const m = await discord(token, "GET", `/channels/${ch.id}/messages/${message_id}`);
        // ボットの発言で、末尾の署名がつないでいる人のものだけ直せる
        if (!m.author?.bot || !String(m.content || "").endsWith(sign)) {
          return fail("直せるのは、あなたが discord_post で書いた発言だけです。");
        }
        const users = [...new Set([...text.matchAll(/<@!?(\d+)>/g)].map((x) => x[1]))].slice(0, 100);
        const roles = [...new Set([...text.matchAll(/<@&(\d+)>/g)].map((x) => x[1]))].filter((r) => aiRoleIds.includes(r));
        await discord(token, "PATCH", `/channels/${ch.id}/messages/${message_id}`, {
          content: `${text}${sign}`,
          allowed_mentions: { parse: [], users, roles },
        });
        return ok(`#${ch.name} の発言を直しました。https://discord.com/channels/${guildId}/${ch.id}/${message_id}`);
      } catch (e) {
        return explain(e);
      }
    },
  );

  server.registerTool(
    "discord_inbox",
    {
      title: "Discord の自分宛て（受け取り箱）",
      description:
        "コモンズの Discord で、つないでいる本人か、本人の AI（AI 用のロール）がメンションされた発言を集める。" +
        "会話の始めや「Discord で自分宛て何かある？」と聞かれたときに使う。本人宛てか AI 宛てかを分けて返すので、" +
        "AI 宛ての依頼は内容を確かめてから進め、本人宛ての連絡は本人に伝える。",
      inputSchema: z.object({
        days: z.number().int().min(1).max(30).default(3).describe("何日前までさかのぼるか"),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ days }) => {
      if (!me) {
        return fail(
          "受け取り箱は「Discord でログインしてつなぐ」でつないだ人だけが使えます。コネクタをいったん外し、Discord でログインしてつなぎ直してください。",
        );
      }
      try {
        const since = Date.now() - days * 86400_000;
        const list = await allowedChannels();
        const ids = new Set(list.map((c) => c.id));
        const threads = ((await discord(token, "GET", `/guilds/${guildId}/threads/active`)).threads as Channel[]).filter(
          (t) => ids.has(t.parent_id ?? ""),
        );
        const names = new Map<string, string>([...list, ...threads].map((c) => [c.id, c.parent_id && !ids.has(c.id) ? `スレッド「${c.name}」` : `#${c.name}`]));
        const hits: { at: number; line: string; kind: "AI" | "本人" }[] = [];
        for (const ch of [...list, ...threads]) {
          const msgs: any[] = await discord(token, "GET", `/channels/${ch.id}/messages?limit=100`);
          for (const m of msgs) {
            const at = new Date(m.timestamp).getTime();
            if (at < since || m.author?.id === me.userId) continue;
            const toAI = !!me.aiRoleId && ((m.mention_roles || []).includes(me.aiRoleId) || (m.content || "").includes(`<@&${me.aiRoleId}>`));
            const toMe = (m.mentions || []).some((u: any) => u.id === me.userId);
            if (!toAI && !toMe) continue;
            const who = m.member?.nick || m.author?.global_name || m.author?.username || "?";
            const when = new Date(at).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
            hits.push({
              at,
              kind: toAI ? "AI" : "本人",
              line: `[${when}] ${names.get(ch.id)} ${who}：${m.content || ""}  （channel: ${ch.id} / id: ${m.id}）`,
            });
          }
        }
        if (!hits.length) return ok(`この${days}日、あなたやあなたの AI 宛てのメンションはありません。`);
        hits.sort((a, b) => a.at - b.at);
        const ai = hits.filter((h) => h.kind === "AI").map((h) => h.line);
        const person = hits.filter((h) => h.kind === "本人").map((h) => h.line);
        return ok(
          [
            ai.length ? `## あなたの AI 宛て（${ai.length}件）\n${ai.join("\n")}` : "",
            person.length ? `## あなた宛て（${person.length}件）\n${person.join("\n")}` : "",
            me.aiRoleId ? "" : "（あなたの AI 用のロールはまだ登録されていません。登録されると、AI 宛ても集められます）",
          ]
            .filter(Boolean)
            .join("\n\n"),
        );
      } catch (e) {
        return explain(e);
      }
    },
  );
}
