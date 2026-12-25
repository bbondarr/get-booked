import { afterEach, beforeEach, describe, expect, jest, test } from "@jest/globals";
import { GmailLinksInterface } from "../../../../../src/CleanCode/Shared/Contract/gmailLinks.contracts.js";
import { AgencyOption } from "../../../../../src/CleanCode/UseCases/RegisterModel/registerModel.contracts.js";
import {
    BLOCKED_MINUTES,
    MAX_WRONG_PASSWORDS,
    RegisterModelStatus,
    RegisterModelUseCase,
    SignUpAction,
    SignUpActionType,
} from "../../../../../src/CleanCode/UseCases/RegisterModel/RegisterModelUseCase.js";
import { SilentLogger } from "../../../../support/logging/SilentLogger.js";

interface Row {
    name: string;
    agencyId: string | null;
    gmailAddress: string | null;
    gmailConnected?: boolean;
}

describe("RegisterModelUseCase", () => {
    /** By chat id; the model id is `model-<chat id>`. */
    let models: Map<number, Row>;
    let agencies: AgencyOption[];
    let useCase: RegisterModelUseCase;

    const update = (modelId: string, change: Partial<Row>): Promise<void> => {
        const chatId = Number(modelId.slice("model-".length));
        const row = models.get(chatId);

        if (!row) {
            throw new Error(`No ${modelId}`);
        }

        models.set(chatId, { ...row, ...change });

        return Promise.resolve();
    };
    const create = (password: string | null, gmailLinks: GmailLinksInterface | null = null) =>
        new RegisterModelUseCase(
            password,
            {
                findSignUp: (chatId) => {
                    const row = models.get(chatId);

                    return Promise.resolve(row ? { modelId: `model-${chatId}`, gmailConnected: false, ...row } : null);
                },
                createModel: ({ chatId, name }) => {
                    models.set(chatId, { name, agencyId: null, gmailAddress: null });

                    return Promise.resolve(`model-${chatId}`);
                },
                listAgencies: () => Promise.resolve(agencies),
                saveAgency: (modelId, agencyId) => update(modelId, { agencyId }),
                isGmailTaken: (address) =>
                    Promise.resolve([...models.values()].some(({ gmailAddress }) => gmailAddress === address)),
                saveGmail: (modelId, gmailAddress) => update(modelId, { gmailAddress }),
            },
            gmailLinks,
            new SilentLogger()
        );
    const act = (action: SignUpAction, chatId = 42) => useCase.execute({ chatId, name: "Anna B", action });
    const open = () => act({ type: SignUpActionType.Open });
    const send = (text: string, chatId = 42) => act({ type: SignUpActionType.Text, text }, chatId);
    const choose = (agencyId: string, chatId = 42) => act({ type: SignUpActionType.Agency, agencyId }, chatId);
    const agencyNeeded = () => ({ status: RegisterModelStatus.AgencyNeeded, agencies });

    beforeEach(() => {
        jest.useFakeTimers();
        models = new Map();
        agencies = [
            { id: "a", name: "Agency A" },
            { id: "b", name: "Agency B" },
        ];
        useCase = create("open sesame");
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    test("asks for password, agency and Gmail address, then is done", async () => {
        await expect(open()).resolves.toEqual({ status: RegisterModelStatus.PasswordNeeded });
        await expect(send(" open sesame ")).resolves.toEqual(agencyNeeded());
        await expect(choose("b")).resolves.toEqual({ status: RegisterModelStatus.GmailNeeded });
        await expect(send("Anna@Gmail.com")).resolves.toEqual({ status: RegisterModelStatus.Registered });

        const done = { status: RegisterModelStatus.AlreadyRegistered };
        await expect(open()).resolves.toEqual(done);
        await expect(send("other@gmail.com")).resolves.toEqual(done);
        await expect(choose("a")).resolves.toEqual(done);
        expect([...models]).toEqual([[42, { name: "Anna B", agencyId: "b", gmailAddress: "anna@gmail.com" }]]);
    });

    test("continues at the missing step after a restart, without the password", async () => {
        await send("open sesame");
        useCase = create("open sesame");
        await expect(open()).resolves.toEqual(agencyNeeded());
        await expect(send("Agency A")).resolves.toEqual(agencyNeeded());

        await choose("a");
        useCase = create("changed");
        await expect(open()).resolves.toEqual({ status: RegisterModelStatus.GmailNeeded });
    });

    test("lets the agency be corrected until sign-up is complete", async () => {
        await send("open sesame");
        await choose("a");
        await expect(choose("b")).resolves.toEqual({ status: RegisterModelStatus.GmailNeeded });
        expect(models.get(42)).toMatchObject({ agencyId: "b" });
    });

    test("an agency button is no way around the password", async () => {
        await expect(choose("a")).resolves.toEqual({ status: RegisterModelStatus.PasswordNeeded });
        expect(models.size).toBe(0);
    });

    test("shows the list again for an agency that does not exist", async () => {
        await send("open sesame");
        await expect(choose("gone")).resolves.toEqual(agencyNeeded());
        expect(models.get(42)).toMatchObject({ agencyId: null });
    });

    test("says so when there are no agencies, and continues once there are", async () => {
        agencies = [];
        await expect(send("open sesame")).resolves.toEqual({ status: RegisterModelStatus.NoAgencies });
        agencies = [{ id: "a", name: "Agency A" }];
        await expect(open()).resolves.toEqual(agencyNeeded());
    });

    test("asks again for an address that is not Gmail or belongs to another model", async () => {
        models.set(1, { name: "Other", agencyId: "a", gmailAddress: "taken@gmail.com" });
        await send("open sesame");
        await choose("a");
        await expect(send("anna@example.com")).resolves.toEqual({ status: RegisterModelStatus.InvalidGmail });
        await expect(send("Taken@gmail.com")).resolves.toEqual({ status: RegisterModelStatus.GmailTaken });
        await expect(send("anna@gmail.com")).resolves.toEqual({ status: RegisterModelStatus.Registered });
    });

    test.each(["", "Open Sesame", "open"])("rejects the password %j", async (password) => {
        await expect(send(password)).resolves.toEqual({ status: RegisterModelStatus.WrongPassword });
        expect(models.size).toBe(0);
    });

    test("blocks only the guessing chat, for a while, even with the right password", async () => {
        for (let attempt = 0; attempt < MAX_WRONG_PASSWORDS; attempt++) {
            await expect(send("guess")).resolves.toEqual({ status: RegisterModelStatus.WrongPassword });
        }

        await expect(send("open sesame")).resolves.toEqual({ status: RegisterModelStatus.TooManyAttempts });
        await expect(send("open sesame", 43)).resolves.toEqual(agencyNeeded());

        jest.advanceTimersByTime(BLOCKED_MINUTES * 60_000);
        await expect(send("open sesame")).resolves.toEqual(agencyNeeded());
    });

    test("lets nobody in without a configured password", async () => {
        useCase = create(null);
        await expect(open()).resolves.toEqual({ status: RegisterModelStatus.Closed });
        await expect(send("")).resolves.toEqual({ status: RegisterModelStatus.Closed });
        expect(models.size).toBe(0);
    });

    describe("with a Google client", () => {
        const connectNeeded = (address: string) => ({
            status: RegisterModelStatus.GmailConnectNeeded,
            connectUrl: `link:model-42:${address}`,
        });

        beforeEach(async () => {
            useCase = create("open sesame", {
                connectLink: ({ modelId, gmailAddress }) => `link:${modelId}:${gmailAddress}`,
            });
            await send("open sesame");
            await choose("a");
        });

        test("ends with a connect link, and gives a new one until Gmail is connected", async () => {
            await expect(send("anna@gmail.com")).resolves.toEqual(connectNeeded("anna@gmail.com"));
            await expect(open()).resolves.toEqual(connectNeeded("anna@gmail.com"));
            await expect(send("hello?")).resolves.toEqual(connectNeeded("anna@gmail.com"));
            await expect(send("anna@gmail.com")).resolves.toEqual(connectNeeded("anna@gmail.com"));

            await update("model-42", { gmailConnected: true });
            await expect(open()).resolves.toEqual({ status: RegisterModelStatus.AlreadyRegistered });
            await send("other@gmail.com");
            expect(models.get(42)).toMatchObject({ gmailAddress: "anna@gmail.com" });
        });

        test("lets a wrong address be corrected until Gmail is connected", async () => {
            models.set(1, { name: "Other", agencyId: "a", gmailAddress: "taken@gmail.com" });
            await send("typo@gmail.com");
            await expect(send("taken@gmail.com")).resolves.toEqual({ status: RegisterModelStatus.GmailTaken });
            await expect(send("anna@gmail.com")).resolves.toEqual(connectNeeded("anna@gmail.com"));
        });
    });
});
