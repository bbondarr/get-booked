import { InlineKeyboard, Bot, Context } from "grammy";
import { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import {
    BLOCKED_MINUTES,
    RegisterModelInput,
    RegisterModelResult,
    RegisterModelStatus,
    SignUpAction,
    SignUpActionType,
} from "../../../CleanCode/UseCases/RegisterModel/RegisterModelUseCase.js";
import { toLoggableError } from "../../Sources/Telegram/createTelegramApi.js";

// Telegram updates (D40, D41): maps messages and buttons to use case arguments and results to replies.

const REGISTER_REPLIES: Record<RegisterModelStatus, string> = {
    [RegisterModelStatus.Closed]: "Sign-up is closed at the moment.",
    [RegisterModelStatus.PasswordNeeded]: "Hi! Please send me the password you were given.",
    [RegisterModelStatus.WrongPassword]: "That password is not right. Please try again.",
    [RegisterModelStatus.TooManyAttempts]: `Too many wrong passwords. Please try again in ${BLOCKED_MINUTES} minutes.`,
    [RegisterModelStatus.AgencyNeeded]: "Which agency are you with? Please choose from the list.",
    [RegisterModelStatus.NoAgencies]: "There are no agencies to choose from yet. Please try again later.",
    [RegisterModelStatus.GmailNeeded]: "What is your Gmail address? Use the one your agency sends castings to.",
    [RegisterModelStatus.InvalidGmail]: "That is not a Gmail address. Please send it like this: name@gmail.com",
    [RegisterModelStatus.GmailTaken]:
        "This Gmail address is already used by another model. Please send a different one.",
    [RegisterModelStatus.GmailConnectNeeded]:
        "Almost done! Please connect your Gmail, so that I can find your agency's emails in it. " +
        "Google will warn that it hasn't verified this app: choose Advanced, then continue, and allow reading emails.\n\n" +
        "Wrong address? Just send me the right one.",
    [RegisterModelStatus.Registered]: "✅ You're signed up. New castings will arrive in this chat.",
    [RegisterModelStatus.AlreadyRegistered]: "✅ You're signed up. New castings will arrive in this chat.",
};

const AGENCY_BUTTON = /^agency:(.+)$/;

export interface BotDependencies {
    register(input: RegisterModelInput): Promise<RegisterModelResult>;
    readonly logger: LoggerInterface;
}

export function registerBotHandlers(bot: Bot, dependencies: BotDependencies): void {
    const { logger } = dependencies;

    const signUp = async (
        context: Context & { readonly chat: { readonly id: number }; readonly from: TelegramUser },
        action: SignUpAction
    ): Promise<void> => {
        const result = await dependencies.register({
            chatId: context.chat.id,
            name: fullName(context.from),
            action,
        });

        const buttons = buttonsFor(result);
        await context.reply(REGISTER_REPLIES[result.status], buttons ? { reply_markup: buttons } : {});
    };

    // Private chats only: in a group, every member would see the model's castings.
    bot.chatType("private").command("start", (context) => signUp(context, { type: SignUpActionType.Open }));

    // For setting ADMIN_TELEGRAM_CHAT_ID (D24); works in groups too.
    bot.command("chatid", (context) => context.reply(String(context.chat.id)));

    bot.chatType("private").callbackQuery(AGENCY_BUTTON, async (context) => {
        await signUp(context, { type: SignUpActionType.Agency, agencyId: context.match[1] ?? "" });

        try {
            await context.answerCallbackQuery(); // Stops the button's loading animation.
        } catch (error) {
            // Telegram refuses it for a tap from while the bot was offline; the reply above has arrived.
            logger.warning("Could not answer a button", { error: toLoggableError(error) });
        }
    });

    // After the commands: any other text is the password or the Gmail address.
    bot.chatType("private").on("message:text", (context) =>
        signUp(context, { type: SignUpActionType.Text, text: context.message.text })
    );

    // Without this, grammY stops the bot on the first failing update.
    bot.catch(async ({ error, ctx }) => {
        logger.error("Telegram update failed", { updateId: ctx.update.update_id, error: toLoggableError(error) });

        try {
            await ctx.reply("Something went wrong. Please try again in a few minutes.");
        } catch (failure) {
            logger.warning("Could not reply about a failed update", { error: toLoggableError(failure) });
        }
    });
}

function buttonsFor(result: RegisterModelResult): InlineKeyboard | null {
    if (result.status === RegisterModelStatus.AgencyNeeded) {
        return InlineKeyboard.from(result.agencies.map(({ id, name }) => [InlineKeyboard.text(name, `agency:${id}`)]));
    }

    if (result.status === RegisterModelStatus.GmailConnectNeeded) {
        return new InlineKeyboard().url("Connect Gmail", result.connectUrl);
    }

    return null;
}

interface TelegramUser {
    readonly first_name: string;
    readonly last_name?: string;
}

function fullName(user: TelegramUser): string {
    return [user.first_name, user.last_name].filter(Boolean).join(" ");
}
