import { auth, gmail } from "@googleapis/gmail";
import { z } from "zod";
import {
    Consent,
    ConsentOutcome,
    GmailConsentInterface,
} from "../../../CleanCode/UseCases/ConnectMailbox/connectMailbox.contracts.js";
import { GmailInterface } from "../../../CleanCode/UseCases/SyncMailbox/syncMailbox.contracts.js";
import { GmailAccessLostException } from "../../../CleanCode/UseCases/SyncMailbox/syncMailbox.exceptions.js";
import { SecretBox } from "../Crypto/SecretBox.js";
import { GmailInbox } from "./GmailInbox.js";
import { askGoogle, GoogleApiError } from "./googleApiError.js";

const SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const LINK_CONTEXT = "gmail-connect-link";
/** RFC 6749: the code or refresh token is invalid, expired or withdrawn. */
const INVALID_GRANT = "invalid_grant";
const TIMEOUT_MS = 30_000;

type OAuthClient = InstanceType<typeof auth.OAuth2>;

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

/** Consent and tokens for `gmail.readonly` (D6). */
export class GoogleOAuth implements GmailConsentInterface, GmailInterface {
    constructor(
        private readonly settings: GoogleSettings,
        private readonly box: SecretBox
    ) {}

    connectLink({ modelId, gmailAddress }: { modelId: string; gmailAddress: string }): string {
        const expiresAt = new Date().getTime() + LINK_VALID_HOURS * 60 * 60_000;

        return this.client().generateAuthUrl({
            scope: SCOPE,
            // Both are needed to get a refresh token every time, not only at the first consent.
            access_type: "offline",
            prompt: "consent",
            login_hint: gmailAddress,
            state: this.box.seal(JSON.stringify({ modelId, expiresAt }), LINK_CONTEXT),
        });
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
        const client = this.client();
        const answer = await orNullIfInvalid(client.getToken(code));

        if (!answer) {
            return { outcome: ConsentOutcome.Expired };
        }

        const { tokens } = answer;

        // The owner can sign in and still leave the permission unticked.
        if (!tokens.scope?.split(" ").includes(SCOPE)) {
            return { outcome: ConsentOutcome.PermissionMissing };
        }

        if (!tokens.refresh_token) {
            throw new Error("Google gave no refresh token");
        }

        client.setCredentials(tokens);
        const profile = await this.inbox(client).profile();

        return { outcome: ConsentOutcome.Granted, refreshToken: tokens.refresh_token, ...profile };
    }

    async openInbox(refreshToken: string): Promise<GmailInbox> {
        const client = this.client();
        client.setCredentials({ refresh_token: refreshToken });

        // Now and not at the first request, to find out whether there still is access.
        if (!(await orNullIfInvalid(client.getAccessToken()))) {
            throw new GmailAccessLostException();
        }

        return this.inbox(client);
    }

    private client(): OAuthClient {
        const { clientId, clientSecret, redirectUri, tokenUrl } = this.settings;

        return new auth.OAuth2({
            clientId,
            clientSecret,
            redirectUri,
            endpoints: { oauth2TokenUrl: tokenUrl },
            transporterOptions: { timeout: TIMEOUT_MS },
        });
    }

    private inbox(client: OAuthClient): GmailInbox {
        return new GmailInbox(
            gmail({ version: "v1", auth: client, rootUrl: this.settings.gmailApiUrl, timeout: TIMEOUT_MS })
        );
    }
}

/** null when Google does not accept the code or refresh token (any more). */
async function orNullIfInvalid<T>(request: Promise<T>): Promise<T | null> {
    try {
        return await askGoogle(request);
    } catch (error) {
        if (error instanceof GoogleApiError && error.code === INVALID_GRANT) {
            return null;
        }

        throw error;
    }
}
