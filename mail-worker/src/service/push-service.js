import dayjs from 'dayjs';

// QQ 邮件推送设置：存 D1 push_setting 表（懒建表，同 friend_remark 套路，
// 不用跑 init 迁移）。选 D1 不选 KV：设置要按 user_id 精确读写、收信钩子
// 要按收件人查，D1 主键查询可靠；KV 最终一致，刚改的开关可能读到旧值。
const LEVELS = ['title', 'from', 'preview'];

function genBindCode() {
	const bytes = new Uint8Array(6);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

const pushService = {

	async ensureTable(c) {
		await c.env.db.prepare(`CREATE TABLE IF NOT EXISTS push_setting (
			user_id INTEGER PRIMARY KEY,
			email TEXT NOT NULL DEFAULT '',
			enabled INTEGER NOT NULL DEFAULT 0,
			bind_code TEXT NOT NULL DEFAULT '',
			content_level TEXT NOT NULL DEFAULT 'from',
			created_at DATETIME,
			update_time DATETIME
		)`).run();
	},

	async getSetting(c, userId) {
		await this.ensureTable(c);
		const row = await c.env.db.prepare(
			`SELECT enabled, bind_code, content_level FROM push_setting WHERE user_id = ?`
		).bind(userId).first();
		if (!row) {
			return { enabled: false, bindCode: '', contentLevel: 'from' };
		}
		return {
			enabled: !!row.enabled,
			bindCode: row.bind_code || '',
			contentLevel: LEVELS.includes(row.content_level) ? row.content_level : 'from'
		};
	},

	// params: { enabled?, contentLevel?, resetBindCode? }
	async saveSetting(c, params, userId, email) {
		await this.ensureTable(c);
		const cur = await this.getSetting(c, userId);
		const enabled = params.enabled === undefined ? cur.enabled : !!params.enabled;
		const contentLevel = LEVELS.includes(params.contentLevel) ? params.contentLevel : cur.contentLevel;
		let bindCode = cur.bindCode;
		if (!bindCode || params.resetBindCode) {
			bindCode = genBindCode();
		}
		const now = dayjs().format('YYYY-MM-DD HH:mm:ss');
		await c.env.db.prepare(
			`INSERT INTO push_setting (user_id, email, enabled, bind_code, content_level, created_at, update_time)
			 VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(user_id) DO UPDATE SET email = excluded.email, enabled = excluded.enabled,
			 bind_code = excluded.bind_code, content_level = excluded.content_level, update_time = excluded.update_time`
		).bind(userId, email || '', enabled ? 1 : 0, bindCode, contentLevel, now, now).run();
		return { enabled, bindCode, contentLevel };
	},

	// 外部邮件入库后调用。失败只记日志，绝不影响收信。
	async notifyNewEmail(c, emailRow) {
		try {
			if (!emailRow || !emailRow.userId) return;
			// 内部邮件不推送：发件域名是本站域名
			const fromDomain = (emailRow.sendEmail || '').split('@')[1] || '';
			const domains = Array.isArray(c.env.domain) ? c.env.domain : [];
			if (domains.includes(fromDomain)) return;

			await this.ensureTable(c);
			const row = await c.env.db.prepare(
				`SELECT enabled, bind_code, content_level FROM push_setting WHERE user_id = ?`
			).bind(emailRow.userId).first();
			if (!row || !row.enabled || !row.bind_code) return;

			// 验证码邮件：只推验证码本身，不带标题/发件人/正文，保护隐私
			// 正文可能只有 HTML 没有纯文本（emailRow.text 为空），把 HTML 去标签后一起找
			const htmlText = (emailRow.content || '')
				.replace(/<style[\s\S]*?<\/style>/gi, ' ')
				.replace(/<script[\s\S]*?<\/script>/gi, ' ')
				.replace(/<[^>]+>/g, ' ')
				.replace(/&nbsp;/gi, ' ')
				.replace(/\s+/g, ' ');
			const hay = (emailRow.subject || '') + ' ' + (emailRow.text || '') + ' ' + htmlText;
			if (/验证码|校验码|动态码|verification|otp|one[- ]?time (?:code|password)|security code/i.test(hay)) {
				const m = hay.match(/(?:验证码|校验码|动态码|verification code|security code|one[- ]?time (?:code|password)|otp|code)[^A-Za-z0-9]{0,30}([A-Za-z0-9]{4,8})\b/i)
					|| hay.match(/\b(\d{6})\b/)
					|| hay.match(/\b(\d{4,8})\b/);
				await fetch('https://bot.qixuan.ccwu.cc/push', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json', 'X-Push-Secret': c.env.pushSecret || '' },
					// 提取不到码也不推标题/发件人，只提醒去邮箱看
					body: JSON.stringify({ bind_code: row.bind_code, title: m ? m[1] : '收到验证码邮件，请打开邮箱查看', raw: true })
				});
				return;
			}
			const level = LEVELS.includes(row.content_level) ? row.content_level : 'from';
			const body = { bind_code: row.bind_code, title: emailRow.subject || '(无标题)' };
			if (level === 'from' || level === 'preview') {
				body.from = emailRow.name ? `${emailRow.name} <${emailRow.sendEmail}>` : (emailRow.sendEmail || '');
			}
			if (level === 'preview') {
				const text = (emailRow.text || '').replace(/\s+/g, ' ').trim();
				body.preview = text.slice(0, 200);
			}

			await fetch('https://bot.qixuan.ccwu.cc/push', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'X-Push-Secret': c.env.pushSecret || ''
				},
				body: JSON.stringify(body)
			});
		} catch (e) {
			console.error('QQ推送失败（不影响收信）:', e);
		}
	}
};

export default pushService;
