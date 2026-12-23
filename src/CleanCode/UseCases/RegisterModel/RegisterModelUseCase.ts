import type { LoggerInterface } from "../../Shared/Contract/logger.contracts.js";
import { parseGmailAddress } from "../../Shared/Domain/gmailAddress.js";
import type { AgencyOption, ModelRegistrationStoreInterface, SignUp } from "./registerModel.contracts.js";

export const MAX_WRONG_PASSWORDS = 5;
export const BLOCKED_MINUTES = 60;

export type RegisterModelStatus =
    /** No password is configured, so nobody can sign up. */
    | "closed"
    | "password_needed"
    | "wrong_password"
    | "too_many_attempts"
    /** The agencies have not been seeded. */
    | "no_agencies"
    | "gmail_needed"
    | "invalid_gmail"
    | "gmail_taken"
    | "registered"
    | "already_registered";

export type RegisterModelResult =
    | { readonly status: RegisterModelStatus }
    | { readonly status: "agency_needed"; readonly agencies: readonly AgencyOption[] };

/** What the person did: opened the bot, wrote something, or chose an agency from the list. */
export type SignUpAction =
    | { readonly type: "open" }
    | { readonly type: "text"; readonly text: string }
    | { readonly type: "agency"; readonly agencyId: string };

export interface RegisterModelInput {
    readonly chatId: number;
    /** Name on the Telegram account. */
    readonly name: string;
    readonly action: SignUpAction;
}

/**
 * Sign-up in the bot: shared password (D40), then agency, then Gmail address (D41).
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
        private readonly logger: LoggerInterface
    ) {}

    async execute({ chatId, name, action }: RegisterModelInput): Promise<RegisterModelResult> {
        const signUp = await this.store.findSignUp(chatId);

        if (!signUp) {
            return this.enterPassword(chatId, name, action);
        }

        if (signUp.agencyId !== null && signUp.gmailAddress !== null) {
            return { status: "already_registered" };
        }

        // Also after the first choice, so that a wrong tap can be corrected until sign-up is complete.
        if (action.type === "agency") {
            return this.chooseAgency(signUp, action.agencyId);
        }

        if (signUp.agencyId === null) {
            return this.askForAgency();
        }

        return action.type === "text" ? this.enterGmail(signUp, action.text) : { status: "gmail_needed" };
    }

    private async enterPassword(chatId: number, name: string, action: SignUpAction): Promise<RegisterModelResult> {
        if (this.password === null) {
            return { status: "closed" };
        }

        if (action.type !== "text") {
            return { status: "password_needed" };
        }

        const wrong = this.recentWrongPasswords(chatId);

        if (wrong >= MAX_WRONG_PASSWORDS) {
            return { status: "too_many_attempts" };
        }

        if (action.text.trim() !== this.password) {
            this.wrongPasswords.set(chatId, { count: wrong + 1, lastAt: new Date().getTime() });
            this.logger.warning("Wrong bot password", { attempt: wrong + 1 });

            return { status: "wrong_password" };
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

            return { status: "no_agencies" };
        }

        return { status: "agency_needed", agencies };
    }

    private async chooseAgency(signUp: SignUp, agencyId: string): Promise<RegisterModelResult> {
        const agencies = await this.store.listAgencies();

        // A button from an old message can name an agency that no longer exists.
        if (!agencies.some(({ id }) => id === agencyId)) {
            return this.askForAgency();
        }

        await this.store.saveAgency(signUp.modelId, agencyId);

        return { status: "gmail_needed" };
    }

    private async enterGmail(signUp: SignUp, text: string): Promise<RegisterModelResult> {
        const gmailAddress = parseGmailAddress(text);

        if (!gmailAddress) {
            return { status: "invalid_gmail" };
        }

        if (await this.store.isGmailTaken(gmailAddress)) {
            this.logger.warning("Gmail address already belongs to another model", { modelId: signUp.modelId });

            return { status: "gmail_taken" };
        }

        await this.store.saveGmail(signUp.modelId, gmailAddress);

        this.logger.info("Model registered", { modelId: signUp.modelId });

        return { status: "registered" };
    }

    private recentWrongPasswords(chatId: number): number {
        const wrong = this.wrongPasswords.get(chatId);

        if (!wrong || new Date().getTime() - wrong.lastAt >= BLOCKED_MINUTES * 60_000) {
            return 0;
        }

        return wrong.count;
    }
}
