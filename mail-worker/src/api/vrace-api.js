import app from '../hono/hono';
import vraceService from '../service/vrace-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.post('/vrace/create', async (c) => {
	const data = await vraceService.createRace(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/vrace/join', async (c) => {
	const data = await vraceService.joinRace(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/vrace/room', async (c) => {
	const data = await vraceService.getRoom(c, c.req.query().code, userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/vrace/start', async (c) => {
	const data = await vraceService.startRace(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/vrace/progress', async (c) => {
	const data = await vraceService.updateProgress(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/vrace/leave', async (c) => {
	await vraceService.leaveRace(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});
