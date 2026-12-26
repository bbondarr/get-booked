-- Models come only from sign-up in the bot, which always saves the chat (D41).
-- Fails without changing anything if a model from before that is left; give it a chat id or delete it first.

ALTER TABLE "models" ALTER COLUMN "telegramChatId" SET NOT NULL;
