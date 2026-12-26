import {
    AgencyOption,
    ModelRegistrationStoreInterface,
    SignUp,
} from "../../../CleanCode/UseCases/RegisterModel/registerModel.contracts.js";
import { Database } from "./createPrismaClient.js";

/** Sign-up in the bot (D40, D41). */
export class PrismaModelRegistrationStore implements ModelRegistrationStoreInterface {
    constructor(private readonly db: Database) {}

    async createModel({ chatId, name }: { chatId: number; name: string }): Promise<string> {
        const { id } = await this.db.fashionModel.create({
            data: { name, telegramChatId: BigInt(chatId) },
            select: { id: true },
        });

        return id;
    }

    async findSignUp(chatId: number): Promise<SignUp | null> {
        const row = await this.db.fashionModel.findUnique({
            where: { telegramChatId: BigInt(chatId) },
            select: { id: true, agencyId: true, gmailAddress: true, googleRefreshTokenEnc: true },
        });

        return (
            row && {
                modelId: row.id,
                agencyId: row.agencyId,
                gmailAddress: row.gmailAddress,
                gmailConnected: row.googleRefreshTokenEnc !== null,
            }
        );
    }

    async listAgencies(): Promise<AgencyOption[]> {
        return this.db.agency.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
    }

    async saveAgency(modelId: string, agencyId: string): Promise<void> {
        await this.db.fashionModel.update({ where: { id: modelId }, data: { agencyId } });
    }

    async isGmailTaken(gmailAddress: string): Promise<boolean> {
        return (await this.db.fashionModel.count({ where: { gmailAddress } })) > 0;
    }

    async saveGmail(modelId: string, gmailAddress: string): Promise<void> {
        await this.db.fashionModel.update({
            where: { id: modelId },
            data: { gmailAddress, gmailHistoryId: null, gmailSyncedAt: null },
        });
    }
}
