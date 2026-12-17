const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');

router.use(auth);

/* READ: notifications + unseen count */
router.get('/', (req, res) => {
  const notifications = db.prepare(
    `SELECT n.*, u.username AS sender_username
     FROM notifications n JOIN users u ON u.id = n.sender_id
     WHERE n.recipient_id = ? ORDER BY n.id DESC`
  ).all(req.user.id);
  const { c } = db.prepare(
    'SELECT COUNT(*) AS c FROM notifications WHERE recipient_id = ? AND is_seen = 0'
  ).get(req.user.id);
  res.json({ unseen_count: c, notifications });
});

/* UPDATE: mark ALL as seen (declared before /:id) */
router.put('/seen-all', (req, res) => {
  const info = db.prepare(
    'UPDATE notifications SET is_seen = 1 WHERE recipient_id = ? AND is_seen = 0'
  ).run(req.user.id);
  res.json({ updated: info.changes });
});

/* UPDATE: mark ONE as seen (on click) */
router.put('/:id/seen', (req, res) => {
  const info = db.prepare(
    'UPDATE notifications SET is_seen = 1 WHERE id = ? AND recipient_id = ?'
  ).run(req.params.id, req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'Notification not found' });
  res.json({ updated: 1 });
});

/* DELETE: manual delete by its recipient */
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM notifications WHERE id = ? AND recipient_id = ?')
    .run(req.params.id, req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'Notification not found' });
  res.json({ deleted: true });
});

module.exports = router;
