import { GmailLinksInterface } from "../../Shared/Contract/gmailLinks.contracts.js";
import { LoggerInterface } from "../../Shared/Contract/logger.contracts.js";
import { parseGmailAddress } from "../../Shared/Domain/gmailAddress.js";
import { AgencyOption, ModelRegistrationStoreInterface, SignUp } from "./registerModel.contracts.js";

export const MAX_WRONG_PASSWORDS = 5;
export const BLOCKED_MINUTES = 60;

export enum RegisterModelStatus {
    /** No password is configured, so nobody can sign up. */
    Closed = "closed",
    PasswordNeeded = "password_needed",
    WrongPassword = "wrong_password",
    TooManyAttempts = "too_many_attempts",
    AgencyNeeded = "agency_needed",
    /** The agencies have not been seeded. */
    NoAgencies = "no_agencies",
    GmailNeeded = "gmail_needed",
    InvalidGmail = "invalid_gmail",
    GmailTaken = "gmail_taken",
    /** The owner still has to give access at Google (D48). */
    GmailConnectNeeded = "gmail_connect_needed",
    /** Everything is entered; only without a Google client, when there is nothing to connect to. */
    Registered = "registered",
    AlreadyRegistered = "already_registered",
}

export type RegisterModelResult =
    | {
          readonly status: Exclude<
              RegisterModelStatus,
              RegisterModelStatus.AgencyNeeded | RegisterModelStatus.GmailConnectNeeded
          >;
      }
    | { readonly status: RegisterModelStatus.GmailConnectNeeded; readonly connectUrl: string }
    | { readonly status: RegisterModelStatus.AgencyNeeded; readonly agencies: readonly AgencyOption[] };

export enum SignUpActionType {
    Open = "open",
    Text = "text",
    Agency = "agency",
}

/** What the person did: opened the bot, wrote something, or chose an agency from the list. */
export type SignUpAction =
    | { readonly type: SignUpActionType.Open }
    | { readonly type: SignUpActionType.Text; readonly text: string }
    | { readonly type: SignUpActionType.Agency; readonly agencyId: string };

export interface RegisterModelInput {
    readonly chatId: number;
    /** Name on the Telegram account. */
    readonly name: string;
    readonly action: SignUpAction;
}

/**
 * Sign-up in the bot: shared password (D40), then agency, then Gmail address (D41), then access to it at Google (D48).
 * The right password creates the model; the later answers are saved on it, so what is missing
 * tells the step, also after a restart.
 * After too many wrong passwords a chat has to wait. The count is in memory, which is enough
 * because only one bot process runs (D15); a restart clears it.
 */
export class RegisterModelUseCase {
    private readonly wrongPasswords = new Map<number, { count: number; lastAt: number }>();

    constructor(
        private readonly password: string | null,
        private readonly store: ModelRegistrationStoreInterface,
        /** null without a Google client: sign-up then ends with the address. */
        private readonly gmailLinks: GmailLinksInterface | null,
        private readonly logger: LoggerInterface
    ) {}

    async execute({ chatId, name, action }: RegisterModelInput): Promise<RegisterModelResult> {
        const signUp = await this.store.findSignUp(chatId);

        if (!signUp) {
            return this.enterPassword(chatId, name, action);
        }

        if (signUp.agencyId !== null && signUp.gmailAddress !== null) {
            return this.gmailLinks === null || signUp.gmailConnected
                ? { status: RegisterModelStatus.AlreadyRegistered }
                : this.connectGmail(this.gmailLinks, signUp, signUp.gmailAddress, action);
        }

        // Also after the first choice, so that a wrong tap can be corrected until sign-up is complete.
        if (action.type === SignUpActionType.Agency) {
            return this.chooseAgency(signUp, action.agencyId);
        }

        if (signUp.agencyId === null) {
            return this.askForAgency();
        }

        return action.type === SignUpActionType.Text
            ? this.enterGmail(signUp, action.text)
            : { status: RegisterModelStatus.GmailNeeded };
    }

    private async enterPassword(chatId: number, name: string, action: SignUpAction): Promise<RegisterModelResult> {
        if (this.password === null) {
            return { status: RegisterModelStatus.Closed };
        }

        if (action.type !== SignUpActionType.Text) {
            return { status: RegisterModelStatus.PasswordNeeded };
        }

        const wrong = this.recentWrongPasswords(chatId);

        if (wrong >= MAX_WRONG_PASSWORDS) {
            return { status: RegisterModelStatus.TooManyAttempts };
        }

        if (action.text.trim() !== this.password) {
            this.wrongPasswords.set(chatId, { count: wrong + 1, lastAt: new Date().getTime() });
            this.logger.warning("Wrong bot password", { attempt: wrong + 1 });

            return { status: RegisterModelStatus.WrongPassword };
        }

        const modelId = await this.store.createModel({ chatId, name });
        this.wrongPasswords.delete(chatId);
        this.logger.info("Sign-up started", { modelId });

        return this.askForAgency();
    }

    private async askForAgency(): Promise<RegisterModelResult> {
        const agencies = await this.store.listAgencies();

        if (agencies.length === 0) {
            this.logger.error("Nobody can sign up: there are no agencies");

            return { status: RegisterModelStatus.NoAgencies };
        }

        return { status: RegisterModelStatus.AgencyNeeded, agencies };
    }

    private async chooseAgency(signUp: SignUp, agencyId: string): Promise<RegisterModelResult> {
        const agencies = await this.store.listAgencies();

        // A button from an old message can name an agency that no longer exists.
        if (!agencies.some(({ id }) => id === agencyId)) {
            return this.askForAgency();
        }

        await this.store.saveAgency(signUp.modelId, agencyId);

        return { status: RegisterModelStatus.GmailNeeded };
    }

    private async enterGmail(signUp: SignUp, text: string): Promise<RegisterModelResult> {
        const gmailAddress = parseGmailAddress(text);

        if (!gmailAddress) {
            return { status: RegisterModelStatus.InvalidGmail };
        }

        if (await this.store.isGmailTaken(gmailAddress)) {
            this.logger.warning("Gmail address already belongs to another model", { modelId: signUp.modelId });

            return { status: RegisterModelStatus.GmailTaken };
        }

        await this.store.saveGmail(signUp.modelId, gmailAddress);

        this.logger.info("Model registered", { modelId: signUp.modelId });

        return this.gmailLinks
            ? this.connectNeeded(this.gmailLinks, signUp.modelId, gmailAddress)
            : { status: RegisterModelStatus.Registered };
    }

    /** Until the mailbox is connected, another address replaces the first one, so that a typing mistake can be corrected. */
    private async connectGmail(
        links: GmailLinksInterface,
        signUp: SignUp,
        currentAddress: string,
        action: SignUpAction
    ): Promise<RegisterModelResult> {
        const newAddress = action.type === SignUpActionType.Text ? parseGmailAddress(action.text) : null;

        return newAddress !== null && newAddress !== currentAddress
            ? this.enterGmail(signUp, newAddress)
            : this.connectNeeded(links, signUp.modelId, currentAddress);
    }

    private connectNeeded(links: GmailLinksInterface, modelId: string, gmailAddress: string): RegisterModelResult {
        return {
            status: RegisterModelStatus.GmailConnectNeeded,
            connectUrl: links.connectLink({ modelId, gmailAddress }),
        };
    }

    private recentWrongPasswords(chatId: number): number {
        const wrong = this.wrongPasswords.get(chatId);

        if (!wrong || new Date().getTime() - wrong.lastAt >= BLOCKED_MINUTES * 60_000) {
            return 0;
        }

        return wrong.count;
    }
}
