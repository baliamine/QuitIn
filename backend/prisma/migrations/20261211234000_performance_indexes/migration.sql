-- Additive indexes for feed, unread badges, notification dedupe, and auth tokens.
-- No data is rewritten or deleted.

CREATE INDEX "posts_author_id_created_at_idx" ON "posts"("author_id", "created_at");

CREATE INDEX "notifications_user_id_read_idx" ON "notifications"("user_id", "read");

CREATE INDEX "notifications_user_id_actor_id_type_created_at_idx" ON "notifications"("user_id", "actor_id", "type", "created_at");

CREATE INDEX "messages_conversation_id_deleted_at_read_at_idx" ON "messages"("conversation_id", "deleted_at", "read_at");

CREATE INDEX "conversation_participants_user_id_deleted_at_idx" ON "conversation_participants"("user_id", "deleted_at");

CREATE INDEX "email_tokens_user_id_type_idx" ON "email_tokens"("user_id", "type");
