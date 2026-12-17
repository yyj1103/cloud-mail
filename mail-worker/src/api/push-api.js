import app from '../hono/hono';
import pushService from '../service/push-service';
import userService from '../service/user-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/push/setting', async (c) => {
	const setting = await pushService.getSetting(c, userContext.getUserId(c));
	return c.json(result.ok(setting));
});

app.post('/push/setting', async (c) => {
	const userId = userContext.getUserId(c);
	const user = await userService.selectByIdIncludeDel(c, userId);
	const setting = await pushService.saveSetting(c, await c.req.json(), userId, user?.email || '');
	return c.json(result.ok(setting));
});

// 机器人查询绑定码对应邮箱（共享密钥校验）
app.get('/push/whoami', async (c) => {
	if (!c.env.pushSecret || c.req.header('X-Push-Secret') !== c.env.pushSecret) {
		return c.json(result.fail('unauthorized'), 401);
	}
	const code = c.req.query('bind_code') || '';
	const row = await c.env.db.prepare(
		`SELECT email, enabled, content_level FROM push_setting WHERE bind_code = ?`
	).bind(code).first();
	if (!row) return c.json(result.fail('not found'), 404);
	return c.json(result.ok({ email: row.email, enabled: !!row.enabled, contentLevel: row.content_level }));
});
