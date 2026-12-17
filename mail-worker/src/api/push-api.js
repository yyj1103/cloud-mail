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
