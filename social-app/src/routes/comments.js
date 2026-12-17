const router = require('express').Router();
const db = require('../db');
const { auth } = require('../middleware/auth');

const getComment = (id) => db.prepare('SELECT * FROM comments WHERE id = ?').get(id);
const getPost = (id) => db.prepare('SELECT * FROM posts WHERE id = ?').get(id);

/* ---------- CREATE (comment or reply) + auto notification ---------- */
router.post('/', auth, (req, res) => {
  const { post_id, content, parent_id = null } = req.body || {};
  if (!post_id || !content || !content.trim())
    return res.status(400).json({ error: 'post_id and content required' });

  const post = getPost(post_id);
  if (!post) return res.status(404).json({ error: 'Post not found' });

  let parent = null;
  if (parent_id !== null && parent_id !== undefined) {
    parent = getComment(parent_id);
    if (!parent || parent.post_id !== Number(post_id))
      return res.status(400).json({ error: 'Invalid parent_id for this post' });
  }

  const create = db.transaction(() => {
    const info = db.prepare(
      'INSERT INTO comments (post_id, user_id, parent_id, content) VALUES (?, ?, ?, ?)'
    ).run(post_id, req.user.id, parent ? parent.id : null, content.trim());
    const comment = getComment(info.lastInsertRowid);

    // Recipient: reply -> parent comment owner, comment -> post owner
    const recipientId = parent ? parent.user_id : post.user_id;
    const type = parent ? 'reply' : 'comment';
    if (recipientId !== req.user.id) { // never notify yourself
      const message = parent
        ? `${req.user.username} replied to your comment`
        : `${req.user.username} commented on your post`;
      db.prepare(
        'INSERT INTO notifications (recipient_id, sender_id, comment_id, type, message) VALUES (?,?,?,?,?)'
      ).run(recipientId, req.user.id, comment.id, type, message);
    }
    return comment;
  });

  res.status(201).json(create());
});

/* ---------- READ: main comments, then nested replies ---------- */
function loadReplies(commentId) {
  const replies = db.prepare(
    `SELECT c.*, u.username FROM comments c JOIN users u ON u.id = c.user_id
     WHERE c.parent_id = ? ORDER BY c.id ASC`
  ).all(commentId);
  return replies.map((r) => ({ ...r, replies: loadReplies(r.id) }));
}

router.get('/post/:postId', (req, res) => {
  if (!getPost(req.params.postId)) return res.status(404).json({ error: 'Post not found' });
  const main = db.prepare(
    `SELECT c.*, u.username FROM comments c JOIN users u ON u.id = c.user_id
     WHERE c.post_id = ? AND c.parent_id IS NULL ORDER BY c.id ASC`
  ).all(req.params.postId);
  res.json(main.map((c) => ({ ...c, replies: loadReplies(c.id) })));
});

/* ---------- UPDATE: owner only ---------- */
router.put('/:id', auth, (req, res) => {
  const c = getComment(req.params.id);
  if (!c) return res.status(404).json({ error: 'Comment not found' });
  if (c.user_id !== req.user.id) return res.status(403).json({ error: 'Only the owner can edit' });
  const { content } = req.body || {};
  if (!content || !content.trim()) return res.status(400).json({ error: 'content required' });
  db.prepare("UPDATE comments SET content = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
    .run(content.trim(), c.id);
  res.json(getComment(c.id));
});

/* ---------- DELETE: comment owner or post owner; cascades replies + notifications ---------- */
router.delete('/:id', auth, (req, res) => {
  const c = getComment(req.params.id);
  if (!c) return res.status(404).json({ error: 'Comment not found' });
  const post = getPost(c.post_id);
  if (c.user_id !== req.user.id && post.user_id !== req.user.id)
    return res.status(403).json({ error: 'Only the comment owner or post owner can delete' });
  db.prepare('DELETE FROM comments WHERE id = ?').run(c.id); // FK cascade handles the rest
  res.json({ deleted: true });
});

module.exports = router;
