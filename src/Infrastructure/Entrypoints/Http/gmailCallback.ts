import { RequestHandler } from "express";
import { LoggerInterface } from "../../../CleanCode/Shared/Contract/logger.contracts.js";
import { ConnectMailboxResult } from "../../../CleanCode/UseCases/ConnectMailbox/ConnectMailboxUseCase.js";

const NEW_LINK = "Write anything to the Telegram bot to get a new link.";

const PAGES: Record<ConnectMailboxResult, { readonly status: number; readonly title: string; readonly text: string }> =
    {
        [ConnectMailboxResult.Connected]: {
            status: 200,
            title: "✅ Gmail is connected",
            text: "New castings will arrive in Telegram. You can close this page.",
        },
        [ConnectMailboxResult.LinkExpired]: {
            status: 400,
            title: "This link no longer works",
            text: `It was used before or is too old. ${NEW_LINK}`,
        },
        [ConnectMailboxResult.Declined]: {
            status: 400,
            title: "Gmail is not connected",
            text: `Without access to your emails, castings cannot reach you. ${NEW_LINK}`,
        },
        [ConnectMailboxResult.PermissionMissing]: {
            status: 400,
            title: "One permission is missing",
            text: `Please tick the box that allows reading your emails. ${NEW_LINK}`,
        },
        [ConnectMailboxResult.WrongAccount]: {
            status: 400,
            title: "This is a different Gmail account",
            text:
                "Please sign in with the address you gave the Telegram bot. " +
                "If that address was wrong, send the bot the right one.",
        },
    };

/** Google sends the owner here after the consent page (D6): maps the query to the use case and its result to a page. */
export function gmailCallback(
    connect: (input: { readonly state: string; readonly code: string | null }) => Promise<ConnectMailboxResult>,
    logger: LoggerInterface
): RequestHandler {
    return async (request, response) => {
        const { state, code } = request.query;
        let page: { readonly status: number; readonly title: string; readonly text: string };

        try {
            page =
                PAGES[
                    await connect({
                        state: typeof state === "string" ? state : "",
                        code: typeof code === "string" && code !== "" ? code : null,
                    })
                ];
        } catch (error) {
            logger.error("Connecting Gmail failed", { error });
            page = {
                status: 500,
                title: "Something went wrong",
                text: `Please try again in a few minutes. ${NEW_LINK}`,
            };
        }

        response
            .status(page.status)
            // The address of this page holds the code from Google.
            .set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" })
            .type("html")
            .send(
                `<!doctype html><html lang="en"><meta charset="utf-8">` +
                    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${page.title}</title>` +
                    `<body style="font: 18px/1.5 system-ui; max-width: 32rem; margin: 4rem auto; padding: 0 1rem">` +
                    `<h1>${page.title}</h1><p>${page.text}</p></body></html>`
            );
    };
}
