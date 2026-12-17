// End-to-end test: run with `npm test`
process.env.DB_FILE = ':memory:';
const assert = require('assert');
const app = require('../src/app');

(async () => {
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, url, body, token) => {
    const r = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, data: await r.json() };
  };
  const reg = async (u) => (await call('POST', '/auth/register', { username: u, password: '123456' })).data;

  const alice = await reg('alice'), bob = await reg('bob'), carol = await reg('carol');
  const post = (await call('POST', '/posts', { content: 'Hello world' }, alice.token)).data;

  // CREATE comment (bob -> alice's post) => notification for alice
  const c1 = (await call('POST', '/comments', { post_id: post.id, content: 'Nice post' }, bob.token)).data;
  // alice comments on her own post => NO notification
  await call('POST', '/comments', { post_id: post.id, content: 'Thanks all' }, alice.token);
  // CREATE reply (alice -> bob's comment) => notification for bob
  const r1 = (await call('POST', '/comments', { post_id: post.id, content: 'You are welcome', parent_id: c1.id }, alice.token)).data;
  // nested reply (carol -> alice's reply)
  const r2 = (await call('POST', '/comments', { post_id: post.id, content: 'Agree', parent_id: r1.id }, carol.token)).data;
  // self reply => no notification
  await call('POST', '/comments', { post_id: post.id, content: 'self', parent_id: c1.id }, bob.token);

  // READ tree
  let tree = (await call('GET', `/comments/post/${post.id}`)).data;
  assert.equal(tree.length, 2);
  const t1 = tree.find((c) => c.id === c1.id);
  assert.equal(t1.replies.length, 2);
  assert.equal(t1.replies.find((r) => r.id === r1.id).replies[0].id, r2.id);

  // Notifications READ
  let an = (await call('GET', '/notifications', null, alice.token)).data;
  assert.equal(an.unseen_count, 2); // bob's comment + carol's reply
  let bn = (await call('GET', '/notifications', null, bob.token)).data;
  assert.equal(bn.unseen_count, 1); // alice's reply

  // Seen: single + all
  await call('PUT', `/notifications/${an.notifications[0].id}/seen`, null, alice.token);
  an = (await call('GET', '/notifications', null, alice.token)).data;
  assert.equal(an.unseen_count, 1);
  await call('PUT', '/notifications/seen-all', null, alice.token);
  an = (await call('GET', '/notifications', null, alice.token)).data;
  assert.equal(an.unseen_count, 0);
  // can't mark someone else's notification
  assert.equal((await call('PUT', `/notifications/${bn.notifications[0].id}/seen`, null, alice.token)).status, 404);

  // UPDATE: owner only
  assert.equal((await call('PUT', `/comments/${c1.id}`, { content: 'x' }, alice.token)).status, 403);
  const upd = await call('PUT', `/comments/${c1.id}`, { content: 'Great post!' }, bob.token);
  assert.equal(upd.data.content, 'Great post!');

  // DELETE permission: carol is neither owner nor post owner
  assert.equal((await call('DELETE', `/comments/${c1.id}`, null, carol.token)).status, 403);
  // post owner (alice) can delete bob's comment => cascade replies + notifications
  assert.equal((await call('DELETE', `/comments/${c1.id}`, null, alice.token)).status, 200);
  tree = (await call('GET', `/comments/post/${post.id}`)).data;
  assert.equal(tree.length, 1);
  bn = (await call('GET', '/notifications', null, bob.token)).data;
  assert.equal(bn.notifications.length, 0); // reply notification auto-deleted
  an = (await call('GET', '/notifications', null, alice.token)).data;
  assert.equal(an.notifications.length, 0); // both auto-deleted

  // Manual notification delete
  const c3 = (await call('POST', '/comments', { post_id: post.id, content: 'again' }, bob.token)).data;
  an = (await call('GET', '/notifications', null, alice.token)).data;
  assert.equal(an.notifications.length, 1);
  assert.equal((await call('DELETE', `/notifications/${an.notifications[0].id}`, null, alice.token)).status, 200);
  an = (await call('GET', '/notifications', null, alice.token)).data;
  assert.equal(an.notifications.length, 0);

  console.log('✅ All tests passed');
  server.close();
})().catch((e) => { console.error('❌', e); process.exit(1); });
