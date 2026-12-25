import { z } from "zod";
import { GmailLinksInterface } from "../../../CleanCode/Shared/Contract/gmailLinks.contracts.js";
import {
    Consent,
    ConsentOutcome,
    GmailConsentInterface,
} from "../../../CleanCode/UseCases/ConnectMailbox/connectMailbox.contracts.js";
import { GmailInterface } from "../../../CleanCode/UseCases/SyncMailbox/syncMailbox.contracts.js";
import { GmailAccessLostException } from "../../../CleanCode/UseCases/SyncMailbox/syncMailbox.exceptions.js";
import { SecretBox } from "../Crypto/SecretBox.js";
import { GmailInbox } from "./GmailInbox.js";
import { GoogleApiError, googleRequest } from "./googleRequest.js";

const CONSENT_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const LINK_CONTEXT = "gmail-connect-link";
/** RFC 6749: the code or refresh token is invalid, expired or withdrawn. */
const INVALID_GRANT = "invalid_grant";

export const LINK_VALID_HOURS = 24;

export interface GoogleSettings {
    readonly clientId: string;
    readonly clientSecret: string;
    readonly redirectUri: string;
    /** Other than Google's only for tests. */
    readonly tokenUrl: string;
    readonly gmailApiUrl: string;
}

const LinkSchema = z.object({ modelId: z.string(), expiresAt: z.number() });
const TokensSchema = z.object({
    access_token: z.string().min(1),
    refresh_token: z.string().min(1).optional(),
    scope: z.string().default(""),
});

/** Consent and tokens for `gmail.readonly` (D6). */
export class GoogleOAuth implements GmailLinksInterface, GmailConsentInterface, GmailInterface {
    constructor(
        private readonly settings: GoogleSettings,
        private readonly box: SecretBox
    ) {}

    connectLink({ modelId, gmailAddress }: { modelId: string; gmailAddress: string }): string {
        const expiresAt = new Date().getTime() + LINK_VALID_HOURS * 60 * 60_000;
        const url = new URL(CONSENT_URL);
        url.search = new URLSearchParams({
            client_id: this.settings.clientId,
            redirect_uri: this.settings.redirectUri,
            response_type: "code",
            scope: SCOPE,
            // Both are needed to get a refresh token every time, not only at the first consent.
            access_type: "offline",
            prompt: "consent",
            login_hint: gmailAddress,
            state: this.box.seal(JSON.stringify({ modelId, expiresAt }), LINK_CONTEXT),
        }).toString();

        return url.toString();
    }

    readLink(state: string): string | null {
        const text = this.box.open(state, LINK_CONTEXT);

        if (text === null) {
            return null;
        }

        const { modelId, expiresAt } = LinkSchema.parse(JSON.parse(text));

        return new Date().getTime() < expiresAt ? modelId : null;
    }

    async redeem(code: string): Promise<Consent> {
        const tokens = await this.requestTokens({
            grant_type: "authorization_code",
            code,
            redirect_uri: this.settings.redirectUri,
        });

        if (!tokens) {
            return { outcome: ConsentOutcome.Expired };
        }

        // The owner can sign in and still leave the permission unticked.
        if (!tokens.scope.split(" ").includes(SCOPE)) {
            return { outcome: ConsentOutcome.PermissionMissing };
        }

        if (!tokens.refresh_token) {
            throw new Error("Google gave no refresh token");
        }

        const profile = await this.inbox(tokens.access_token).profile();

        return { outcome: ConsentOutcome.Granted, refreshToken: tokens.refresh_token, ...profile };
    }

    async openInbox(refreshToken: string): Promise<GmailInbox> {
        const tokens = await this.requestTokens({ grant_type: "refresh_token", refresh_token: refreshToken });

        if (!tokens) {
            throw new GmailAccessLostException();
        }

        return this.inbox(tokens.access_token);
    }

    private inbox(accessToken: string): GmailInbox {
        return new GmailInbox(this.settings.gmailApiUrl, accessToken);
    }

    /** null when Google does not accept the code or refresh token (any more). */
    private async requestTokens(grant: Readonly<Record<string, string>>): Promise<z.infer<typeof TokensSchema> | null> {
        const { clientId, clientSecret, tokenUrl } = this.settings;
        const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...grant });

        try {
            return await googleRequest(tokenUrl, { method: "POST", body }, TokensSchema);
        } catch (error) {
            if (error instanceof GoogleApiError && error.code === INVALID_GRANT) {
                return null;
            }

            throw error;
        }
    }
}
