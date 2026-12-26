// Contracts owned by the use case (ts-usecase-002, D26); implemented in Infrastructure/Sources.

export interface AgencyOption {
    readonly id: string;
    readonly name: string;
}

/** How far the owner of a chat has come. null = not entered yet. */
export interface SignUp {
    readonly modelId: string;
    readonly agencyId: string | null;
    readonly gmailAddress: string | null;
    /** The owner has given access at Google, and it still works as far as we know. */
    readonly gmailConnected: boolean;
}

export interface ModelRegistrationStoreInterface {
    findSignUp(chatId: number): Promise<SignUp | null>;
    /** Creates a model with this chat and the default timezone and language. */
    createModel(input: { readonly chatId: number; readonly name: string }): Promise<string>;
    listAgencies(): Promise<AgencyOption[]>;
    saveAgency(modelId: string, agencyId: string): Promise<void>;
    isGmailTaken(gmailAddress: string): Promise<boolean>;
    /** Also forgets how far the mailbox was read, because another address is another mailbox. */
    saveGmail(modelId: string, gmailAddress: string): Promise<void>;
}
