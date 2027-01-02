import app from '../hono/hono';
import result from '../model/result';
import BizError from '../error/biz-error';
import userContext from '../security/user-context';

// 抖音去水印工作台（只做抖音，管理员 + VIP用户可用，普通用户不行）。
// 原理：分享文案里提取抖音链接 → 跟随短链跳转拿作品 ID →
// 抖音详情接口（api.amemv.com，免登录）拿标题/作者/封面/播放地址 →
// 播放地址去掉水印标记（playwm→play），并用 vid 走 aweme.snssdk.com
// 原画播放端点 302 拿原画直链。服务器不存视频文件，只返回直链，
// 历史只存元数据进 D1。直链会过期，历史里点重新解析即可。
// 参考过开源项目 jiuhunwl/short_videos 的 Workers 版确认接口原理
// （其许可为非商业协议，本实现为按原理自写的最小版本，未复制其代码）。

const VERSION = 'douyin-workbench-v2-20270102';
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 13; 2210132C Build/TKQ1.220829.002) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const RATE_LIMIT_PER_HOUR = 60;
const HISTORY_KEEP = 100;

// 权限集中一处：管理员，或角色为「VIP用户」（用户口中的至尊VIP新悦会员）。
// 角色名在 D1 的 role 表里（后台可改名），所以现查数据库认名字/key，
// 不靠登录缓存里的旧角色信息；改名成至尊VIP新悦会员也能认。
const VIP_ROLE_NAMES = ['VIP用户', '至尊VIP新悦会员'];

async function requireDouyinAccess(c) {
	const user = userContext.getUser(c);
	if (!user) throw new BizError('抖音工作台只开放给管理员和VIP用户', 403);
	if (user.email === c.env.admin) return user;
	try {
		const row = await c.env.db.prepare(
			`SELECT r.name AS roleName, r.key AS roleKey
			 FROM user u LEFT JOIN role r ON r.role_id = u.type
			 WHERE u.user_id = ?`
		).bind(user.userId).first();
		const name = row && row.roleName ? String(row.roleName).trim() : '';
		const key = row && row.roleKey ? String(row.roleKey).trim() : '';
		if (VIP_ROLE_NAMES.includes(name) || /vip/i.test(key)) return user;
	} catch (_) {}
	throw new BizError('抖音工作台只开放给管理员和VIP用户', 403);
}

async function ensureTable(c) {
await c.env.db.prepare(`CREATE TABLE IF NOT EXISTS douyin_history (
id INTEGER PRIMARY KEY AUTOINCREMENT,
user_id INTEGER NOT NULL,
aweme_id TEXT NOT NULL DEFAULT '',
source_url TEXT NOT NULL DEFAULT '',
title TEXT NOT NULL DEFAULT '',
author TEXT NOT NULL DEFAULT '',
cover TEXT NOT NULL DEFAULT '',
type TEXT NOT NULL DEFAULT 'video',
created_at TEXT NOT NULL
)`).run();
}

async function checkRateLimit(c, userId) {
try {
const hour = new Date().toISOString().slice(0, 13);
const key = `douyin_rate_${userId}_${hour}`;
const count = Number(await c.env.kv.get(key) || 0);
if (count >= RATE_LIMIT_PER_HOUR) {
throw new BizError('解析太频繁了，一小时后再试', 429);
}
await c.env.kv.put(key, String(count + 1), { expirationTtl: 3600});
} catch (e) {
if (e instanceof BizError) throw e;
// KV 限流失败不挡正常解析
}
}

function isDouyinHost(host) {
return host === 'douyin.com' || host.endsWith('.douyin.com')
|| host === 'iesdouyin.com' || host.endsWith('.iesdouyin.com');
}

// 从整段分享文案里提取第一个抖音链接，只认抖音域名，防 SSRF。
function extractDouyinUrl(text) {
const matches = String(text || '').match(/https?:\/\/[^\s，。；、"'<>]+/gi) || [];
for (const raw of matches) {
const cleaned = raw.replace(/[)）\]}>]+$/, '');
try {
const u = new URL(cleaned);
if ((u.protocol === 'https:' || u.protocol === 'http:') && isDouyinHost(u.hostname.toLowerCase())) {
return u.toString();
}
} catch (_) {}
}
return null;
}

function awemeIdFromUrl(url) {
try {
const u = new URL(url);
const m = u.pathname.match(/\/(?:video|note)\/(\d{15,20})/);
if (m) return m[1];
const modal = u.searchParams.get('modal_id');
if (modal && /^\d{15,20}$/.test(modal)) return modal;
} catch (_) {}
return null;
}

// 跟随短链跳转（手动逐跳校验域名，只允许跳到抖音自家域名）。
async function resolveAwemeId(startUrl) {
let current = startUrl;
for (let i = 0; i < 6; i++) {
const id = awemeIdFromUrl(current);
if (id) return id;
let resp;
try {
resp = await fetch(current, {
method: 'GET',
redirect: 'manual',
headers: { 'user-agent': DESKTOP_UA, 'accept-language': 'zh-CN,zh;q=0.9'}
});
} catch (_) {
throw new BizError('打开抖音链接失败，网络可能被拦，稍后再试', 502);
}
const location = resp.headers.get('location');
try { await resp.body?.cancel();} catch (_) {}
if (resp.status < 300 || resp.status >= 400 ||!location) break;
let next;
try {
next = new URL(location, current);
} catch (_) {
break;
}
if (next.protocol!== 'https:' && next.protocol!== 'http:') break;
if (!isDouyinHost(next.hostname.toLowerCase())) break;
current = next.toString();
}
return awemeIdFromUrl(current);
}

async function fetchDetail(awemeId) {
let lastReason = '';
for (const aid of ['6383', '392139']) {
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 15000);
try {
const params = new URLSearchParams({
aweme_id: awemeId,
aid,
device_platform: 'web',
version_code: '190500',
version_name: '19.5.0'
});
const resp = await fetch(`https://api.amemv.com/aweme/v1/aweme/detail/?${params}`, {
headers: { 'user-agent': MOBILE_UA, accept: 'application/json, text/plain, */*'},
signal: controller.signal
});
if (resp.status === 403 || resp.status === 429) {
lastReason = '抖音接口暂时把服务器拦了（风控），过一会儿再试';
continue;
}
if (!resp.ok) {
lastReason = `抖音详情接口返回 HTTP ${resp.status}`;
continue;
}
const json = await resp.json().catch(() => null);
if (!json || typeof json.status_code!== 'number') {
lastReason = '抖音详情接口返回了看不懂的数据';
continue;
}
if (json.status_code!== 0 ||!json.aweme_detail) {
lastReason = '抖音没返回这个作品，可能已删除、私密或需要登录才能看';
continue;
}
if (String(json.aweme_detail.aweme_id || '')!== awemeId) {
lastReason = '抖音返回的作品对不上链接';
continue;
}
return json.aweme_detail;
} catch (e) {
lastReason = controller.signal.aborted? '请求抖音详情超时，稍后再试': '请求抖音详情失败，稍后再试';
} finally {
clearTimeout(timer);
}
}
throw new BizError(lastReason || '解析失败', 502);
}

function httpsUrl(url) {
if (typeof url!== 'string' ||!url) return '';
return url.startsWith('http://')? 'https://' + url.slice(7): url;
}

function noWatermark(url) {
return httpsUrl(String(url || '').replace(/playwm/g, 'play'));
}

function firstUrl(obj) {
const list = obj && Array.isArray(obj.url_list)? obj.url_list: [];
return list.length? httpsUrl(list[0]): '';
}

// 用 vid 走原画播放端点，302 后就是原画直链；拿不到返回空串。
async function resolveOriginalUrl(vid) {
if (!vid) return '';
let current = `https://aweme.snssdk.com/aweme/v1/play/?video_id=${encodeURIComponent(vid)}&ratio=default&line=0`;
for (let i = 0; i < 3; i++) {
let resp;
try {
resp = await fetch(current, {
method: 'GET',
redirect: 'manual',
headers: { 'user-agent': MOBILE_UA}
});
} catch (_) {
return '';
}
const location = resp.headers.get('location');
try { await resp.body?.cancel();} catch (_) {}
if (resp.status < 300 || resp.status >= 400 ||!location) return '';
let next;
try {
next = new URL(location, current);
} catch (_) {
return '';
}
if (next.protocol!== 'https:' && next.protocol!== 'http:') return '';
current = next.toString();
if (!/(^|\.)(douyinvod\.com|zjcdn\.com|bytecdn\.cn|bytedance\.com|snssdk\.com)$/.test(next.hostname.toLowerCase())) {
// 跳到抖音 CDN 之外就不认，避免被带去奇怪的地址
return '';
}
if (!next.hostname.toLowerCase().endsWith('snssdk.com')) {
return httpsUrl(current);
}
}
return '';
}

function buildQualities(video) {
const qualities = [];
const seen = new Set();
const gears = Array.isArray(video.bit_rate)? [...video.bit_rate]: [];
gears.sort((a, b) => (Number(b?.play_addr?.height || 0) - Number(a?.play_addr?.height || 0))
|| (Number(b?.bit_rate || 0) - Number(a?.bit_rate || 0)));
for (const gear of gears) {
const addr = gear && gear.play_addr;
const raw = addr && Array.isArray(addr.url_list)? addr.url_list[0]: '';
if (!raw) continue;
const url = noWatermark(raw);
if (seen.has(url)) continue;
seen.add(url);
const height = Number(addr.height || 0);
qualities.push({
label: height? `${height}p`: (gear.gear_name || '默认画质'),
gear: gear.gear_name || '',
width: Number(addr.width || 0),
height,
bitRate: Number(gear.bit_rate || 0),
size: Number(addr.data_size || 0),
url
});
if (qualities.length >= 8) break;
}
if (!qualities.length) {
const raw = video.play_addr && Array.isArray(video.play_addr.url_list)? video.play_addr.url_list[0]: '';
if (raw) {
qualities.push({
label: video.height? `${video.height}p`: '默认画质',
gear: '',
width: Number(video.width || 0),
height: Number(video.height || 0),
bitRate: 0,
size: Number(video.play_addr.data_size || 0),
url: noWatermark(raw)
});
}
}
return qualities;
}

app.post('/douyin/parse', async (c) => {
const user = await requireDouyinAccess(c);
const params = await c.req.json().catch(() => null);
const text = params && typeof params.text === 'string'? params.text.slice(0, 4000): '';
if (!text.trim()) throw new BizError('先粘贴抖音分享链接或整段分享文案', 400);

const sourceUrl = extractDouyinUrl(text);
if (!sourceUrl) {
throw new BizError('没在文案里找到抖音链接，只支持 v.douyin.com / douyin.com 的链接', 400);
}

await checkRateLimit(c, user.userId);

const awemeId = await resolveAwemeId(sourceUrl);
if (!awemeId) {
throw new BizError('这个链接没有跳到具体作品，可能已失效，或不是单个视频/图集链接，请在抖音里重新复制链接', 400);
}

const detail = await fetchDetail(awemeId);
const video = detail.video && typeof detail.video === 'object'? detail.video: {};
const imageList = Array.isArray(detail.images) && detail.images.length? detail.images
: (Array.isArray(detail.image_list)? detail.image_list: []);

const images = [];
const livePhotos = [];
for (const img of imageList) {
if (!img || typeof img!== 'object') continue;
const url = firstUrl(img);
if (url) images.push(url);
const liveRaw = img.video && img.video.play_addr && Array.isArray(img.video.play_addr.url_list)
? img.video.play_addr.url_list[0]: '';
if (url && liveRaw) livePhotos.push({ image: url, video: noWatermark(liveRaw)});
}

const type = images.length? (livePhotos.length? 'live': 'image'): 'video';
const qualities = type === 'video'? buildQualities(video): [];

if (type === 'video') {
const vid = video.play_addr && video.play_addr.uri? String(video.play_addr.uri): '';
const original = await resolveOriginalUrl(vid);
if (original &&!qualities.some(q => q.url === original)) {
qualities.unshift({
label: '原画',
gear: 'original',
width: Number(video.width || 0),
height: Number(video.height || 0),
bitRate: 0,
size: 0,
url: original
});
}
if (!qualities.length) {
throw new BizError('抖音返回了作品信息，但没拿到可下载的视频地址', 502);
}
}

const author = detail.author && typeof detail.author === 'object'? detail.author: {};
const music = detail.music && typeof detail.music === 'object'? detail.music: {};
const cover = firstUrl(video.origin_cover) || firstUrl(video.cover)
|| firstUrl(detail.cover) || images[0] || '';
const title = typeof detail.desc === 'string'? detail.desc: '';
const authorName = typeof author.nickname === 'string'? author.nickname: '';
const durationMs = Number(video.duration || 0);

const data = {
version: VERSION,
awemeId,
type,
title,
author: {
name: authorName,
avatar: firstUrl(author.avatar_thumb)
},
cover,
duration: durationMs >= 1000? Math.round(durationMs / 1000): durationMs,
qualities,
images,
livePhotos,
music: {
title: music.title || music.music_name || '',
author: music.author || music.owner_nickname || '',
url: firstUrl(music.play_url),
cover: firstUrl(music.cover_thumb) || firstUrl(music.cover_thumb_medium)
},
originalUrl: `https://www.douyin.com/${type === 'video'? 'video': 'note'}/${awemeId}`,
sourceUrl
};

// 历史只存元数据；存失败不影响本次解析结果。
try {
await ensureTable(c);
await c.env.db.prepare(
`INSERT INTO douyin_history (user_id, aweme_id, source_url, title, author, cover, type, created_at)
VALUES (?,?,?,?,?,?,?,?)`
).bind(user.userId, awemeId, sourceUrl, title.slice(0, 500), authorName.slice(0, 100),
cover.slice(0, 1000), type, new Date().toISOString()).run();
await c.env.db.prepare(
`DELETE FROM douyin_history WHERE user_id =? AND id NOT IN
(SELECT id FROM douyin_history WHERE user_id =? ORDER BY id DESC LIMIT?)`
).bind(user.userId, user.userId, HISTORY_KEEP).run();
} catch (_) {}

return c.json(result.ok(data));
});

app.get('/douyin/history', async (c) => {
const user = await requireDouyinAccess(c);
await ensureTable(c);
const rows = await c.env.db.prepare(
`SELECT id, aweme_id AS awemeId, source_url AS sourceUrl, title, author, cover, type, created_at AS createdAt
FROM douyin_history WHERE user_id =? ORDER BY id DESC LIMIT?`
).bind(user.userId, HISTORY_KEEP).all();
return c.json(result.ok({ version: VERSION, list: rows.results || []}));
});

app.delete('/douyin/history/:id', async (c) => {
const user = await requireDouyinAccess(c);
const id = Number(c.req.param('id'));
if (!Number.isInteger(id) || id <= 0) throw new BizError('记录不对', 400);
await ensureTable(c);
await c.env.db.prepare(
`DELETE FROM douyin_history WHERE id =? AND user_id =?`
).bind(id, user.userId).run();
return c.json(result.ok({ version: VERSION}));
});
