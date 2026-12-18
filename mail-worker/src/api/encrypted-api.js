import app from '../hono/hono';
import result from '../model/result';
import BizError from '../error/biz-error';
import userContext from '../security/user-context';
import accountService from '../service/account-service';
import emailService from '../service/email-service';

// 可选加密邮件（仿 Atomic Mail 的密码加密）：
// 正文在发件人浏览器里用密码加密，服务器只存密文，密码从不上服务器。
// 收件人收到一封普通通知邮件，点链接到 /unlock/<id> 输密码，
// 在自己浏览器里解密。普通邮件流程完全不变。

const SITE = 'https://mail.qixuan.ccwu.cc';
const LOGO = SITE + '/mail-pwa.png';
const EXPIRY_CHOICES = [1, 7, 28];

async function ensureTable(c) {
	await c.env.db.prepare(`CREATE TABLE IF NOT EXISTS encrypted_mail (
		id TEXT PRIMARY KEY,
		sender TEXT NOT NULL DEFAULT '',
		recipient TEXT NOT NULL DEFAULT '',
		ciphertext TEXT NOT NULL,
		salt TEXT NOT NULL,
		iv TEXT NOT NULL,
		iterations INTEGER NOT NULL DEFAULT 210000,
		fetch_count INTEGER NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL,
		expires_at TEXT NOT NULL
	)`).run();
}

function genId() {
	const bytes = new Uint8Array(24);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function esc(s) {
	return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtDate(iso) {
	const d = new Date(iso);
	const p = n => String(n).padStart(2, '0');
	return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function notificationHtml(sender, expiresAt, unlockUrl) {
	return `<!DOCTYPE html><html lang="zh-CN"><body style="margin:0;padding:32px 16px;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#111;">
<div style="max-width:560px;margin:0 auto;">
<div style="text-align:center;margin-bottom:28px;">
<img src="${LOGO}" width="56" height="56" alt="七玄Mail" style="border-radius:12px;vertical-align:middle;">
<span style="font-size:30px;font-weight:700;vertical-align:middle;margin-left:10px;">七玄Mail</span>
</div>
<div style="font-size:24px;font-weight:600;margin-bottom:24px;">你收到一封加密邮件</div>
<div style="background:#f4f4f5;border-radius:16px;padding:20px 22px;margin-bottom:28px;">
<div style="font-size:15px;font-weight:600;margin-bottom:6px;">发件人</div>
<div style="font-size:16px;color:#3b4fd8;margin-bottom:18px;">${esc(sender)}</div>
<div style="font-size:15px;font-weight:600;margin-bottom:6px;">过期时间</div>
<div style="font-size:16px;">${esc(fmtDate(expiresAt))}</div>
</div>
<a href="${unlockUrl}" style="display:block;text-align:center;background:#000;color:#fff;text-decoration:none;font-size:18px;font-weight:600;padding:18px 0;border-radius:999px;">解锁邮件</a>
<p style="font-size:13px;color:#888;line-height:1.7;margin-top:24px;">点上面的按钮，输入发件人告诉你的密码就能看。密码不在这封邮件里，请向发件人索取。过期后内容将无法打开。</p>
</div></body></html>`;
}

function notificationText(sender, expiresAt, unlockUrl) {
	return `你收到一封加密邮件\n\n发件人：${sender}\n过期时间：${fmtDate(expiresAt)}\n\n点链接输入发件人告诉你的密码就能看：\n${unlockUrl}\n\n密码不在这封邮件里，请向发件人索取。过期后内容将无法打开。`;
}

// 创建加密邮件（需登录）：只收密文，然后用现有发信通道发通知邮件，
// 站内/站外、每日限额都和普通发信一样算。
app.post('/encrypted/create', async (c) => {
	const userId = userContext.getUserId(c);
	const params = await c.req.json();
	const { accountId, name, receiveEmail, ciphertext, salt, iv, iterations, expiryDays } = params || {};

	if (!Array.isArray(receiveEmail) || receiveEmail.length === 0 || receiveEmail.length > 10) {
		throw new BizError('收件人数量不对', 400);
	}
	if (!ciphertext || typeof ciphertext !== 'string' || ciphertext.length > 3000000) {
		throw new BizError('加密内容为空或太大', 400);
	}
	if (!salt || !iv) throw new BizError('加密参数不完整', 400);
	const days = EXPIRY_CHOICES.includes(Number(expiryDays)) ? Number(expiryDays) : 28;
	const iters = Math.min(Math.max(parseInt(iterations) || 210000, 100000), 1000000);

	const accountRow = await accountService.selectById(c, accountId);
	if (!accountRow || accountRow.userId !== userId) {
		throw new BizError('发件账号不对', 403);
	}
	const sender = accountRow.email;

	await ensureTable(c);
	const now = new Date();
	const expiresAt = new Date(now.getTime() + days * 24 * 3600 * 1000).toISOString();
	const created = [];

	for (const recipient of receiveEmail) {
		const id = genId();
		await c.env.db.prepare(
			`INSERT INTO encrypted_mail (id, sender, recipient, ciphertext, salt, iv, iterations, fetch_count, created_at, expires_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
		).bind(id, sender, String(recipient), ciphertext, salt, iv, iters, now.toISOString(), expiresAt).run();

		const unlockUrl = `${SITE}/unlock/${id}`;
		try {
			await emailService.send(c, {
				accountId,
				name: name || '',
				receiveEmail: [recipient],
				ccEmail: [],
				bccEmail: [],
				subject: '你收到一封加密邮件',
				text: notificationText(sender, expiresAt, unlockUrl),
				content: notificationHtml(sender, expiresAt, unlockUrl),
				attachments: []
			}, userId);
		} catch (e) {
			await c.env.db.prepare(`DELETE FROM encrypted_mail WHERE id = ?`).bind(id).run();
			throw e;
		}
		created.push({ recipient, id, expiresAt });
	}

	return c.json(result.ok({ created, expiresAt }));
});

// 公开取密文（解锁页用，不需登录）：过期即删、不再下发；限流防刷。
app.get('/encrypted/public/:id', async (c) => {
	const id = c.req.param('id') || '';
	if (!/^[a-f0-9]{48}$/.test(id)) return c.json(result.fail('不存在', 404), 404);
	await ensureTable(c);
	const row = await c.env.db.prepare(
		`SELECT sender, ciphertext, salt, iv, iterations, fetch_count, expires_at FROM encrypted_mail WHERE id = ?`
	).bind(id).first();
	if (!row) return c.json(result.fail('这封加密邮件不存在', 404), 404);
	if (new Date(row.expires_at).getTime() < Date.now()) {
		await c.env.db.prepare(`DELETE FROM encrypted_mail WHERE id = ?`).bind(id).run();
		return c.json(result.fail('这封加密邮件已过期', 410), 410);
	}
	if (row.fetch_count >= 100) return c.json(result.fail('打开次数太多，请联系发件人重发', 429), 429);

	// 按 IP 限流：每小时最多取 60 次
	try {
		const ip = c.req.header('cf-connecting-ip') || 'unknown';
		const key = 'enc_fetch_' + ip;
		const count = Number(await c.env.kv.get(key) || 0);
		if (count >= 60) return c.json(result.fail('操作太频繁，请稍后再试', 429), 429);
		await c.env.kv.put(key, String(count + 1), { expirationTtl: 3600 });
	} catch (_) {}

	await c.env.db.prepare(`UPDATE encrypted_mail SET fetch_count = fetch_count + 1 WHERE id = ?`).bind(id).run();
	return c.json(result.ok({
		sender: row.sender,
		ciphertext: row.ciphertext,
		salt: row.salt,
		iv: row.iv,
		iterations: row.iterations,
		expiresAt: row.expires_at
	}));
});

// 解锁页（公开，不需登录）：仿截图排版，品牌换成七玄Mail。
app.get('/encrypted/unlock/:id', async (c) => {
	const id = c.req.param('id') || '';
	const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>加密邮件 - 七玄Mail</title>
<link rel="icon" href="/mail-pwa.png">
<style>
body{margin:0;padding:40px 16px;background:#fff;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;color:#111}
.wrap{max-width:560px;margin:0 auto}
.logo{text-align:center;margin-bottom:28px}
.logo img{width:56px;height:56px;border-radius:12px;vertical-align:middle}
.logo span{font-size:30px;font-weight:700;vertical-align:middle;margin-left:10px}
h1{font-size:24px;font-weight:600;margin:0 0 24px}
.card{background:#f4f4f5;border-radius:16px;padding:20px 22px;margin-bottom:24px}
.card .k{font-size:15px;font-weight:600;margin-bottom:6px}
.card .v{font-size:16px;margin-bottom:18px;word-break:break-all}
.card .v:last-child{margin-bottom:0}
.card .sender{color:#3b4fd8}
input[type=password]{width:100%;box-sizing:border-box;font-size:17px;padding:16px;border:1px solid #ddd;border-radius:14px;margin-bottom:16px;outline:none}
input[type=password]:focus{border-color:#111}
button{width:100%;background:#000;color:#fff;border:0;font-size:18px;font-weight:600;padding:18px 0;border-radius:999px;cursor:pointer}
button:disabled{opacity:.5}
.err{color:#c0392b;font-size:14px;margin:14px 0 0;display:none}
.hint{font-size:13px;color:#888;line-height:1.7;margin-top:20px}
#result{display:none}
#subject{font-size:20px;font-weight:700;margin:0 0 16px;word-break:break-word}
iframe{width:100%;border:0;min-height:300px}
</style>
</head>
<body>
<div class="wrap">
<div class="logo"><img src="/mail-pwa.png" alt="七玄Mail"><span>七玄Mail</span></div>
<h1>你收到一封加密邮件</h1>
<div class="card">
<div class="k">发件人</div>
<div class="v sender" id="sender">加载中…</div>
<div class="k">过期时间</div>
<div class="v" id="expiry">加载中…</div>
</div>
<div id="unlockBox">
<input type="password" id="pwd" placeholder="输入密码" autocomplete="off">
<button id="btn">解锁邮件</button>
<p class="err" id="err"></p>
<p class="hint">密码由发件人通过其他方式告诉你，不在这封邮件里。解密在你自己的浏览器里完成，密码不会发到服务器。</p>
</div>
<div id="result">
<div id="subject"></div>
<iframe id="body" sandbox=""></iframe>
</div>
</div>
<script>
var ID = ${JSON.stringify(id)};
var data = null;
function b64ToBytes(b64){var bin=atob(b64);var arr=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);return arr;}
function fmtDate(iso){var d=new Date(iso);function p(n){return String(n).padStart(2,'0');}return d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日 '+p(d.getHours())+':'+p(d.getMinutes());}
function showErr(msg){var e=document.getElementById('err');e.textContent=msg;e.style.display='block';}
fetch('/api/encrypted/public/'+ID).then(function(r){return r.json();}).then(function(j){
  if(j.code!==200){document.getElementById('sender').textContent='—';document.getElementById('expiry').textContent='—';showErr(j.message||'这封加密邮件不存在');document.getElementById('btn').disabled=true;return;}
  data=j.data;
  document.getElementById('sender').textContent=data.sender;
  document.getElementById('expiry').textContent=fmtDate(data.expiresAt);
}).catch(function(){showErr('加载失败，请刷新重试');});
async function unlock(){
  var pwd=document.getElementById('pwd').value;
  if(!pwd){showErr('请先输入密码');return;}
  if(!data){showErr('还没加载好，请稍等');return;}
  var btn=document.getElementById('btn');btn.disabled=true;btn.textContent='解锁中…';
  try{
    var enc=new TextEncoder();
    var baseKey=await crypto.subtle.importKey('raw',enc.encode(pwd),'PBKDF2',false,['deriveKey']);
    var key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b64ToBytes(data.salt),iterations:data.iterations,hash:'SHA-256'},baseKey,{name:'AES-GCM',length:256},false,['decrypt']);
    var plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64ToBytes(data.iv)},key,b64ToBytes(data.ciphertext));
    var payload=JSON.parse(new TextDecoder().decode(plain));
    document.getElementById('unlockBox').style.display='none';
    document.getElementById('result').style.display='block';
    document.getElementById('subject').textContent=payload.subject||'(无标题)';
    var frame=document.getElementById('body');
    frame.srcdoc=payload.html||'';
    frame.onload=function(){try{frame.style.height=(frame.contentDocument.body.scrollHeight+40)+'px';}catch(e){}};
  }catch(e){
    showErr('密码不对，再检查一下');
    btn.disabled=false;btn.textContent='解锁邮件';
  }
}
document.getElementById('btn').addEventListener('click',unlock);
document.getElementById('pwd').addEventListener('keydown',function(e){if(e.key==='Enter')unlock();});
</script>
</body>
</html>`;
	return c.html(html);
});
