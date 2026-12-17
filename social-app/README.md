# Social App – Comments/Replies & Notifications (Node.js + Express + SQLite)

## Run
```
npm install
npm start      # http://localhost:3000
npm test       # end-to-end tests
```

## Database (src/db.js)
- `comments` holds comments AND replies: `parent_id IS NULL` = main comment.
  `parent_id` -> `comments(id) ON DELETE CASCADE` => deleting a comment deletes all its replies.
- `notifications.comment_id` -> `comments(id) ON DELETE CASCADE` => notification auto-deleted with its comment.

## API (all write routes need `Authorization: Bearer <token>`)
Auth: `POST /api/auth/register`, `POST /api/auth/login`
Posts: `GET /api/posts`, `POST /api/posts {content}`, `DELETE /api/posts/:id`

### Comments & Replies
| Op | Route | Rule |
|---|---|---|
| Create | `POST /api/comments {post_id, content, parent_id?}` | parent_id optional (=reply) |
| Read | `GET /api/comments/post/:postId` | main comments (parent_id IS NULL) + nested replies |
| Update | `PUT /api/comments/:id {content}` | owner only |
| Delete | `DELETE /api/comments/:id` | comment owner or post owner; cascades replies |

### Notifications
| Op | Route | Rule |
|---|---|---|
| Create | automatic on comment/reply | only if sender != recipient. Comment -> post owner, Reply -> parent comment owner |
| Read | `GET /api/notifications` | returns `unseen_count` (is_seen = 0) + list |
| Seen (one) | `PUT /api/notifications/:id/seen` | on click |
| Seen (all) | `PUT /api/notifications/seen-all` | |
| Delete | `DELETE /api/notifications/:id` | recipient; auto-deleted when comment is deleted |
