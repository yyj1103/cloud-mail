// 七玄Mail QQ 邮箱助手 — Cloudflare Worker 版（Webhook 模式）
// 单文件，可直接粘贴到 Cloudflare 控制台的 Worker 编辑器。
// 需要绑定：D1 数据库（变量名 DB）
// 需要密钥（Worker 设置 → 变量和密钥，类型选「密钥」）：
//   QQ_APP_ID、QQ_APP_SECRET、GEMINI_API_KEY、PUSH_SECRET
// 可选普通变量：GEMINI_MODEL（不填默认 gemini-3.5-flash-lite）
const BOT_VERSION = 'qq-worker-20261218';
const QQ_API_BASE = 'https://api.sgroup.qq.com';
const MAIL_BASE = 'https://mail.qixuan.ccwu.cc';

const SYSTEM_PROMPT = '你是七玄Mail的邮箱小助手，名字叫七玄仙尊，负责回答客户关于七玄Mail的问题。七玄Mail是免费域名邮箱，网址 mail.qixuan.ccwu.cc，支持 @qixuan.ccwu.cc、@yeqixuan.loc.cc、@yyjsrkl1103.loc.cc 三个后缀，注册需要邀请码，没有邀请码请联系管理员。常见问题：1)怎么绑定推送：登录邮箱进设置开启邮件推送，复制绑定码，点本机器人菜单「绑定」后把绑定码发过来；新邮件会推到QQ。2)验证码：验证码邮件只推送验证码本身，不带标题和正文，保护隐私。3)个人中心：点菜单「个人中心」看自己绑定的邮箱全称和推送状态。4)解绑：点菜单「解绑」取消推送。5)收不到邮件：先确认地址拼写和后缀正确，再等几分钟刷新收件箱，还不行联系管理员。6)发不出邮件：普通账号每天外发有限额，超限第二天恢复；内部互发不受影响。7)换后缀：登录页可切换后缀，不同后缀是不同邮箱账号。不知道的问题就说不清楚，建议联系管理员，不要编造。被问模型时只说自己是邮箱小助手，不提任何模型名称。说话简洁自然，用中文回答，尽量短。';

// ---------- 固定自动回答（不走模型，秒回） ----------
function faqReply(text) {
  const t = String(text || '');
  if (/你是谁|你叫什么|什么模型|用的什么模型/.test(t)) return '我是七玄Mail的邮箱小助手，名字叫七玄仙尊。绑定推送、注册、收发邮件的问题都可以问我。';
  if (/怎么绑定|绑定推送|绑定码/.test(t)) return '登录七玄Mail（mail.qixuan.ccwu.cc）→ 设置 → 开启邮件推送，复制绑定码；再点本机器人菜单「绑定」，把绑定码发过来就行。';
  if (/邀请码|怎么注册|如何注册|注册邮箱/.test(t)) return '七玄Mail是邀请码注册，没有邀请码请联系管理员。登录页可以选后缀：@qixuan.ccwu.cc、@yeqixuan.loc.cc、@yyjsrkl1103.loc.cc。';
  if (/验证码/.test(t)) return '验证码邮件只推送验证码本身，不带标题和正文，保护隐私。先在邮箱设置里绑定推送，验证码就会推到这里。';
  if (/收不到|没收到|收信/.test(t)) return '先确认地址拼写和后缀没错，再等几分钟刷新收件箱。还收不到就把发件地址和时间告诉管理员帮你查。';
  if (/发不出|发不了|限额|外发/.test(t)) return '普通账号每天外发有限额，超限第二天恢复；站内互发不受影响。一直发不出请联系管理员。';
  if (/后缀|换邮箱|切换账号/.test(t)) return '现在有三个后缀：@qixuan.ccwu.cc、@yeqixuan.loc.cc、@yyjsrkl1103.loc.cc。不同后缀是不同账号，登录页选后缀登录。';
  if (/解绑|取消推送|不要推送/.test(t)) return '点菜单「解绑」就能取消推送，之后新邮件不再推到QQ。想恢复再重新绑定就行。';
  if (/个人中心|我的邮箱|绑的哪个/.test(t)) return '点菜单「个人中心」，能看到你绑定的邮箱全称和推送状态。';
  return null;
}

// ---------- D1 存储（懒建表） ----------
let tablesReady = false;
async function ensureTables(env) {
  if (tablesReady) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS bindings (
      bind_code TEXT PRIMARY KEY, openid TEXT NOT NULL, bound_at TEXT NOT NULL)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_bindings_openid ON bindings(openid)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS pending (
      openid TEXT PRIMARY KEY, action TEXT NOT NULL, expires_at INTEGER NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS token_cache (
      id INTEGER PRIMARY KEY, token TEXT NOT NULL, expires_at INTEGER NOT NULL)`),
  ]);
  tablesReady = true;
}
async function bindUser(env, openid, code) {
  await ensureTables(env);
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM bindings WHERE openid = ? OR bind_code = ?').bind(openid, code),
    env.DB.prepare('INSERT INTO bindings (bind_code, openid, bound_at) VALUES (?, ?, ?)').bind(code, openid, now),
  ]);
  return now;
}
async function getByOpenid(env, openid) {
  await ensureTables(env);
  return env.DB.prepare('SELECT bind_code, openid, bound_at FROM bindings WHERE openid = ?').bind(openid).first();
}
async function getByCode(env, code) {
  await ensureTables(env);
  return env.DB.prepare('SELECT bind_code, openid, bound_at FROM bindings WHERE bind_code = ?').bind(code).first();
}
async function setPending(env, openid, action) {
  await ensureTables(env);
  await env.DB.prepare('INSERT OR REPLACE INTO pending (openid, action, expires_at) VALUES (?, ?, ?)')
    .bind(openid, action, Date.now() + 5 * 60 * 1000).run();
}
async function takePending(env, openid) {
  await ensureTables(env);
  const row = await env.DB.prepare('SELECT action, expires_at FROM pending WHERE openid = ?').bind(openid).first();
  if (!row) return null;
  await env.DB.prepare('DELETE FROM pending WHERE openid = ?').bind(openid).run();
  return row.expires_at > Date.now() ? row.action : null;
}

// ---------- QQ access token（内存 + D1 双层缓存） ----------
let memToken = { value: '', expiresAt: 0 };
async function getToken(env) {
  if (memToken.value && Date.now() < memToken.expiresAt - 60000) return memToken.value;
  await ensureTables(env);
  const row = await env.DB.prepare('SELECT token, expires_at FROM token_cache WHERE id = 1').first();
  if (row && Date.now() < row.expires_at - 60000) {
    memToken = { value: row.token, expiresAt: row.expires_at };
    return row.token;
  }
  const res = await fetch('https://bots.qq.com/app/getAppAccessToken', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appId: env.QQ_APP_ID, clientSecret: env.QQ_APP_SECRET }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error('getAppAccessToken failed: ' + res.status);
  const expiresAt = Date.now() + (data.expires_in || 7200) * 1000;
  memToken = { value: data.access_token, expiresAt };
  await env.DB.prepare('INSERT OR REPLACE INTO token_cache (id, token, expires_at) VALUES (1, ?, ?)')
    .bind(data.access_token, expiresAt).run();
  return data.access_token;
}
async function sendC2C(env, openid, content, msgId) {
  const token = await getToken(env);
  const body = { content, msg_type: 0, msg_seq: Math.floor(Math.random() * 100000000) };
  if (msgId) body.msg_id = msgId;
  const res = await fetch(QQ_API_BASE + '/v2/users/' + encodeURIComponent(openid) + '/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'QQBot ' + token },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('QQ send failed: ' + res.status + ' ' + JSON.stringify(data).slice(0, 200));
  return data;
}

// ---------- Gemini 聊天（FAQ 答不了才走这里） ----------
async function chatGemini(env, text, deep) {
  if (!env.GEMINI_API_KEY) return '这个问题我暂时答不了，请联系管理员。';
  try {
    const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT + (deep ? ' 深入思考后回答。' : '') }] },
        contents: [{ parts: [{ text }] }],
      }),
    });
    const j = await r.json().catch(() => ({}));
    const out = j?.candidates?.[0]?.content?.parts?.map(p => p.text).join('')?.trim();
    return out || '这个问题我暂时答不了，请联系管理员。';
  } catch (e) {
    return '助手暂时忙不过来，稍后再试。';
  }
}

// ---------- QQ 消息处理（逻辑同 FAQ 版） ----------
async function handleC2C(env, d) {
  const openid = d && d.author && (d.author.user_openid || d.author.openid || d.author.id);
  const content = ((d && d.content) || '').trim().replace(/^\/(帮助|绑定|个人中心|状态|解绑|深入思考)/, '$1');
  const msgId = d && d.id;
  if (!openid || !content) return;

  const pending = await takePending(env, openid);
  if (pending === 'bind' && /^[A-Za-z0-9_-]{4,64}$/.test(content)) {
    await bindUser(env, openid, content);
    await sendC2C(env, openid, '绑定成功 ✅ 以后新邮件会推送到这里。', msgId);
    return;
  }
  if (pending === 'think') {
    await sendC2C(env, openid, await chatGemini(env, content, true), msgId);
    return;
  }
  if (content === '绑定') {
    await setPending(env, openid, 'bind');
    await sendC2C(env, openid, '把邮箱设置里的绑定码发给我，直接发码就行。', msgId);
    return;
  }
  if (content === '深入思考') {
    await setPending(env, openid, 'think');
    await sendC2C(env, openid, '想深入思考什么？直接把问题发给我。', msgId);
    return;
  }
  const m = content.match(/绑定\s*<?([A-Za-z0-9_-]{4,64})>?/) || content.match(/^([A-Fa-f0-9]{12})$/);
  if (m) {
    await bindUser(env, openid, m[1]);
    await sendC2C(env, openid, '绑定成功 ✅ 以后新邮件会推送到这里。发「解绑」可取消。', msgId);
  } else if (content === '解绑' || content === '/unbind') {
    await ensureTables(env);
    const r = await env.DB.prepare('DELETE FROM bindings WHERE openid = ?').bind(openid).run();
    await sendC2C(env, openid, r.meta.changes ? '已解绑，不再推送邮件。' : '你还没有绑定过。', msgId);
  } else if (['帮助', '菜单', '指令', '/help', 'help', '/start'].includes(content)) {
    await sendC2C(env, openid, '快捷指令：\n绑定 <绑定码> — 绑定邮箱推送\n状态 — 查看绑定状态\n个人中心 — 查看邮箱全称\n解绑 — 取消推送\n深入思考 <问题> — 深度回答\n帮助 — 显示本菜单', msgId);
  } else if (content === '/pc' || content === '个人中心') {
    const rec = await getByOpenid(env, openid);
    if (!rec) {
      await sendC2C(env, openid, '未绑定。在邮箱设置里开启推送后发送：绑定 <绑定码>', msgId);
    } else {
      try {
        const r = await fetch(MAIL_BASE + '/api/push/whoami?bind_code=' + encodeURIComponent(rec.bind_code),
          { headers: { 'X-Push-Secret': env.PUSH_SECRET || '' } });
        const j = await r.json().catch(() => ({}));
        const info = j && j.data;
        await sendC2C(env, openid, info
          ? ('个人中心\n邮箱：' + info.email + '\n推送：' + (info.enabled ? '已开启' : '已关闭') + '\n绑定时间：' + rec.bound_at)
          : '查不到邮箱信息，可能绑定码已重置，请重新绑定。', msgId);
      } catch (e) {
        await sendC2C(env, openid, '查询失败，稍后再试。', msgId);
      }
    }
  } else if (content === '状态' || content === '绑定状态' || content === '/status') {
    const rec = await getByOpenid(env, openid);
    await sendC2C(env, openid, rec ? '已绑定（' + rec.bound_at + '）。版本 ' + BOT_VERSION : '未绑定。在邮箱设置里开启推送后，把绑定码发给我：绑定 <绑定码>', msgId);
  } else if (/^(深入思考|\/think)\s*/.test(content)) {
    const q = content.replace(/^(深入思考|\/think)\s*/, '') || '你好';
    await sendC2C(env, openid, await chatGemini(env, q, true), msgId);
  } else {
    const faq = faqReply(content);
    await sendC2C(env, openid, faq || await chatGemini(env, content, false), msgId);
  }
}

// ---------- Ed25519（QQ Webhook 验签/签名） ----------
function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
function bytesToHex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
// QQ 官方规则：AppSecret 重复拼接至 >=32 字节，取前 32 字节作 Ed25519 seed
function deriveSeed(secret) {
  let s = String(secret || '');
  while (s.length < 32) s += s;
  return new TextEncoder().encode(s.slice(0, 32));
}
let keyCache = { secret: '', priv: null, pub: null };
async function getKeys(secret) {
  if (keyCache.priv && keyCache.secret === secret) return keyCache;
  const seed = deriveSeed(secret);
  const pkcs8 = new Uint8Array(16 + 32);
  pkcs8.set(hexToBytes('302e020100300506032b657004220420'), 0);
  pkcs8.set(seed, 16);
  const priv = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, true, ['sign']);
  const jwk = await crypto.subtle.exportKey('jwk', priv);
  const pubRaw = Uint8Array.from(atob(jwk.x.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const pub = await crypto.subtle.importKey('raw', pubRaw, { name: 'Ed25519' }, false, ['verify']);
  keyCache = { secret, priv, pub };
  return keyCache;
}
async function signOp13(secret, eventTs, plainToken) {
  const { priv } = await getKeys(secret);
  const msg = new TextEncoder().encode(String(eventTs) + String(plainToken));
  const sig = await crypto.subtle.sign('Ed25519', priv, msg);
  return bytesToHex(new Uint8Array(sig));
}
async function verifyEvent(secret, timestamp, signatureHex, bodyText) {
  if (!timestamp || !signatureHex) return false;
  try {
    const { pub } = await getKeys(secret);
    const msg = new TextEncoder().encode(String(timestamp) + bodyText);
    return await crypto.subtle.verify('Ed25519', pub, hexToBytes(signatureHex), msg);
  } catch (e) {
    return false;
  }
}

// ---------- 推送接口（与 Altare 版完全一致，邮箱那边只改网址） ----------
function secretOk(req, env) {
  if (!env.PUSH_SECRET) return false;
  const given = req.headers.get('x-push-secret') || '';
  if (given.length !== env.PUSH_SECRET.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ env.PUSH_SECRET.charCodeAt(i);
  return diff === 0;
}
function buildPushText(body) {
  // raw=true 是验证码邮件：title 里只有验证码本身，几个字就推几个字
  const lines = body.raw ? [String(body.title || '')] : ['📬 新邮件'];
  if (body.from) lines.push('发件人：' + body.from);
  if (!body.raw && body.title) lines.push('标题：' + body.title);
  if (body.preview) lines.push(String(body.preview).slice(0, 500));
  return lines.join('\n');
}
function json(obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'Content-Type': 'application/json' } });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        let bindings = null;
        try {
          await ensureTables(env);
          const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM bindings').first();
          bindings = row ? row.n : 0;
        } catch (e) { /* D1 未绑定时 bindings 为 null */ }
        return json({ ok: true, version: BOT_VERSION, bindings });
      }

      if (req.method === 'POST' && url.pathname === '/webhook') {
        const bodyText = await req.text();
        let pkt;
        try { pkt = JSON.parse(bodyText); } catch (e) { return json({ ok: false }, 400); }
        if (pkt.op === 13) { // 地址校验
          const d = pkt.d || {};
          const signature = await signOp13(env.QQ_APP_SECRET, d.event_ts, d.plain_token);
          return json({ plain_token: d.plain_token, signature });
        }
        if (pkt.op === 1) return json({ op: 11, d: pkt.d }); // 心跳
        if (pkt.op === 0) {
          const ok = await verifyEvent(env.QQ_APP_SECRET,
            req.headers.get('x-signature-timestamp'),
            req.headers.get('x-signature-ed25519'), bodyText);
          if (!ok) return json({ ok: false, error: 'bad signature' }, 401);
          if (pkt.t === 'C2C_MESSAGE_CREATE') {
            ctx.waitUntil(handleC2C(env, pkt.d).catch(e => console.error('[c2c]', e.message)));
          }
          return json({ op: 12, d: 0 }); // 先确认收到，处理在后台
        }
        return json({ op: 12, d: 0 });
      }

      if (req.method === 'POST' && url.pathname === '/push') {
        if (!secretOk(req, env)) return json({ ok: false, error: 'bad secret' }, 401);
        const body = await req.json().catch(() => ({}));
        let openid = body.openid || '';
        if (!openid && body.bind_code) {
          const rec = await getByCode(env, body.bind_code);
          if (rec) openid = rec.openid;
        }
        if (!openid) return json({ ok: false, error: 'not bound' }, 404);
        const result = await sendC2C(env, openid, buildPushText(body));
        return json({ ok: true, message_id: result.id || null });
      }

      if (req.method === 'POST' && url.pathname === '/bind/verify') {
        if (!secretOk(req, env)) return json({ ok: false, error: 'bad secret' }, 401);
        const body = await req.json().catch(() => ({}));
        const rec = body.bind_code ? await getByCode(env, body.bind_code) : null;
        return json({ ok: true, bound: !!rec, bound_at: rec ? rec.bound_at : null });
      }

      return json({ ok: false, error: 'not found' }, 404);
    } catch (e) {
      console.error('[worker]', e.message);
      return json({ ok: false, error: e.message }, 502);
    }
  },
};

// 供本地测试导入（Worker 运行时不影响）
export const _test = { faqReply, buildPushText, deriveSeed, signOp13, verifyEvent, BOT_VERSION };
