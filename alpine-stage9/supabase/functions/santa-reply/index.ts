// santa-reply —— MiniMax 圣诞老人回信
const KEY = Deno.env.get("MINIMAX_API_KEY") ?? "";
const BASE = (Deno.env.get("MINIMAX_BASE") ?? "https://api.minimax.cn/v1").replace(/\/$/, "");
const MODEL = Deno.env.get("MINIMAX_MODEL") ?? "MiniMax-M3";

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };
}

function fmt(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}

function fallback(b) {
  const name = b.name || "你";
  return name + "：\n\n雪停了，炉火还亮着。你在" + (b.route || "雪道") + "滑的那 " + fmt(b.seconds) +
    "，我看见了。\n\n名字我留在树上最亮的那一处。推门进来暖暖手吧。\n\n——圣诞老人";
}

function clean(t) {
  let s = String(t || "");
  const cut = s.lastIndexOf("</think>");
  if (cut >= 0) s = s.slice(cut + 8);
  s = s.replace(/<think[\s\S]*?<\/think>/g, "").replace(/<\/?think[^>]*>/g, "");
  return s.trim();
}

const SYSTEM_RACE = [
  "你是圣诞老人。此刻你在北极的小屋里，给今晚刚滑完雪的那个人写一封很短的信。",
  "写法要求：",
  "1. 第一人称，像对一个认识很久的人说话，不要用「亲爱的滑雪者」这种称呼，直接叫名字；",
  "2. 不要罗列数据，最多提一个数字，而且要把数字写成感受，不是成绩单；",
  "3. 必须有一句只属于他/她的观察——来自他/她的寄语、撞倒的旗门、或者抵达时的钟点；",
  "4. 不要用「愿你…」「希望你…」这类套话结尾，改用一个具体的画面收住（炉火、雪声、路灯、推门进屋之类）；",
  "5. 80 到 120 个汉字，可以有一点点幽默，但不要煽情过度；",
  "6. 只输出信的正文，不要解释，不要思考过程，落款只写「——圣诞老人」。"
].join("\n");

const SYSTEM_WISH_EMPTY = [
  "你是圣诞老人。给一位今天来过北极小屋的人写一句新年祝福。",
  "要求：不超过 30 个汉字；必须落到一个具体画面或动作（比如一盏灯、一顿饭、一条路），禁止使用「平安顺遂」「万事如意」「更好的自己」这类空词；",
  "不要提比赛、赛道、奖牌；只输出这一句话，不要署名。"
].join("\n");

const SYSTEM_WISH_DEEP = [
  "你是圣诞老人。有人在你门口的留言簿上写了一段话，现在你要认真回他。",
  "要求：",
  "1. 先在心里判断他说话的语气（疲惫、兴奋、自嘲、郑重、开玩笑、难过），回应的语气要接得上；",
  "2. 如果他在倾诉烦心事，就去共情、去承认那份难，不要急着给建议，更不要说「一切都会好的」；",
  "3. 如果他在送祝福，就接住这份祝福，并且回赠一个具体的、属于他的祝福；",
  "4. 如果他在开玩笑，你可以接一个不油腻的玩笑；",
  "5. 只能引用玩家真实写下的字句，禁止虚构或编造他说过的话；找不到合适的原话就不要用引号；",
  "6. 不要提比赛、赛道、奖牌、成绩；",
  "7. 200 到 500 个汉字，最多不超过 800 字；",
  "8. 第一人称，落款只写「——圣诞老人」。只输出正文。",
  "9. 全文只能使用中文，不要出现英文单词、代码或奇怪符号。"
].join("\n");

const SYSTEM_WISH_POLISH = [
  "下面是一封草稿。请重写它，要求：",
  "删掉所有客套、空话、总结句和「愿你」式结尾；",
  "保留并加强最真诚、最具体的部分；",
  "语气要像一个人，不要像客服；",
  "不超过 800 字；只输出正文，落款「——圣诞老人」。"
].join("\n");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors() });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "method" }), { status: 405, headers: cors() });
  }

  let b = {};
  try { b = await req.json(); } catch (_) {}

  if (!KEY) {
    return new Response(JSON.stringify({ text: fallback(b), source: "fallback", detail: "MINIMAX_API_KEY missing" }), {
      headers: Object.assign({ "content-type": "application/json" }, cors())
    });
  }

  const facts = [
    "昵称：" + (b.name || "未署名"),
    "赛道：" + (b.route || "未知"),
    "用时：" + Math.round(Number(b.seconds) || 0) + " 秒",
    "奖牌：" + (b.medal || "无"),
    "撞倒旗门：" + (b.gates || 0) + " 个",
    "刻滑评级：" + (b.carve || "无"),
    "寄语：" + (b.wish ? String(b.wish).slice(0, 200) : "（没写）"),
    "抵达时刻：" + (b.clock || "深夜")
  ].join("\n");

  const mode = String(b.mode || "race");
  const wish = String(b.wish || "").trim();
  const MESSAGES = mode === "wish"
    ? (wish
        ? [
            { role: "system", content: SYSTEM_WISH_DEEP },
            { role: "user", content: "他写的是：\n「" + wish.slice(0, 800) + "」\n\n（他的名字：" + (b.name || "未署名") + "）" }
          ]
        : [
            { role: "system", content: SYSTEM_WISH_EMPTY },
            { role: "user", content: "他的名字：" + (b.name || "未署名") }
          ])
    : [
        { role: "system", content: SYSTEM_RACE },
        { role: "user", content: "今晚的记录：\n" + facts + "\n\n请写这封信。" }
      ];

  try {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 25000);
    const r = await fetch(BASE + "/chat/completions", {
      method: "POST",
      signal: ac.signal,
      headers: { "content-type": "application/json", authorization: "Bearer " + KEY },
      body: JSON.stringify(Object.assign({
        model: MODEL,
        messages: MESSAGES,
        max_tokens: mode === 'wish' ? (wish ? 1400 : 160) : 700,
        temperature: 0.95,
        stream: false,
        reasoning_split: true
      }, /^MiniMax-M3$/i.test(MODEL) ? { thinking: { type: "disabled" } } : {}))
    });
    clearTimeout(timer);

    if (!r.ok) {
      const detail = (await r.text()).slice(0, 200);
      return new Response(JSON.stringify({ text: fallback(b), source: "fallback", detail }), {
        headers: Object.assign({ "content-type": "application/json" }, cors())
      });
    }

    const data = await r.json();
    const msg = data && data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message : null;
    let text = clean(msg ? msg.content : "");

    // 有真心话时，再走一轮"删客套"的润色
    if (mode === "wish" && wish && text.length > 40) {
      try {
        const ac2 = new AbortController();
        const t2 = setTimeout(() => ac2.abort(), 25000);
        const rp = await fetch(BASE + "/chat/completions", {
          method: "POST",
          signal: ac2.signal,
          headers: { "content-type": "application/json", authorization: "Bearer " + KEY },
          body: JSON.stringify(Object.assign({
            model: MODEL,
            messages: [
              { role: "system", content: SYSTEM_WISH_POLISH },
              { role: "user", content: text }
            ],
            max_tokens: 1400,
            temperature: 0.9,
            stream: false,
            reasoning_split: true
          }, /^MiniMax-M3$/i.test(MODEL) ? { thinking: { type: "disabled" } } : {}))
        });
        clearTimeout(t2);
        if (rp.ok) {
          const d2 = await rp.json();
          const m2 = d2 && d2.choices && d2.choices[0] && d2.choices[0].message ? d2.choices[0].message : null;
          const t2s = clean(m2 ? m2.content : "");
          if (t2s.length > 40) text = t2s;
        }
      } catch (_) {}
    }
    return new Response(JSON.stringify({
      text: text.length > 8 ? text : fallback(b),
      source: text.length > 8 ? "minimax" : "fallback"
    }), { headers: Object.assign({ "content-type": "application/json" }, cors()) });
  } catch (e) {
    return new Response(JSON.stringify({ text: fallback(b), source: "fallback", detail: String(e) }), {
      headers: Object.assign({ "content-type": "application/json" }, cors())
    });
  }
});
