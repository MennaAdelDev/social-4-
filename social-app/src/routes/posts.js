const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');

router.get('/', (req, res) => {
  res.json(db.prepare(`SELECT p.*, u.username FROM posts p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC`).all());
});

router.post('/', auth, (req, res) => {
  const { content } = req.body || {};
  if (!content || !content.trim()) return res.status(400).json({ error: 'content required' });
  const info = db.prepare('INSERT INTO posts (user_id, content) VALUES (?, ?)').run(req.user.id, content.trim());
  res.status(201).json(db.prepare('SELECT * FROM posts WHERE id = ?').get(info.lastInsertRowid));
});

router.delete('/:id', auth, (req, res) => {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found' });
  if (post.user_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can delete' });
  db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
  res.json({ deleted: true });
});

module.exports = router;
