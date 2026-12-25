import { MailboxPosition } from "../../../CleanCode/Shared/Domain/mailboxPosition.js";
import { MailboxConnectionStoreInterface } from "../../../CleanCode/UseCases/ConnectMailbox/connectMailbox.contracts.js";
import {
    ConnectedMailbox,
    MailboxStoreInterface,
} from "../../../CleanCode/UseCases/SyncMailbox/syncMailbox.contracts.js";
import { SecretBox } from "../Crypto/SecretBox.js";
import { Database } from "./createPrismaClient.js";
import { isUuid } from "./isUuid.js";

/** Access to mailboxes and how far they were read. Refresh tokens are encrypted here and nowhere else (D15). */
export class PrismaMailboxStore implements MailboxStoreInterface, MailboxConnectionStoreInterface {
    constructor(
        private readonly db: Database,
        private readonly box: SecretBox
    ) {}

    async findOwner(modelId: string): Promise<{ gmailAddress: string; position: MailboxPosition | null } | null> {
        if (!isUuid(modelId)) {
            return null;
        }

        const row = await this.db.fashionModel.findUnique({
            where: { id: modelId },
            select: { gmailAddress: true, gmailHistoryId: true, gmailSyncedAt: true },
        });

        return row?.gmailAddress ? { gmailAddress: row.gmailAddress, position: toPosition(row) } : null;
    }

    async connect(modelId: string, access: { refreshToken: string; position: MailboxPosition }): Promise<void> {
        await this.db.fashionModel.update({
            where: { id: modelId },
            data: {
                googleRefreshTokenEnc: this.box.seal(access.refreshToken, tokenContext(modelId)),
                gmailHistoryId: access.position.historyId,
                gmailSyncedAt: access.position.syncedAt,
            },
        });
    }

    async listAgencyDomains(): Promise<string[]> {
        const rows = await this.db.agency.findMany({ select: { emailDomain: true }, orderBy: { emailDomain: "asc" } });

        return rows.map(({ emailDomain }) => emailDomain);
    }

    async listConnected(): Promise<string[]> {
        const rows = await this.db.fashionModel.findMany({
            where: { googleRefreshTokenEnc: { not: null } },
            select: { id: true },
            orderBy: { createdAt: "asc" },
        });

        return rows.map(({ id }) => id);
    }

    async findMailbox(modelId: string): Promise<ConnectedMailbox | null> {
        const row = await this.db.fashionModel.findUnique({
            where: { id: modelId },
            select: {
                googleRefreshTokenEnc: true,
                gmailHistoryId: true,
                gmailSyncedAt: true,
                gmailAddress: true,
                telegramChatId: true,
            },
        });
        const position = row && toPosition(row);

        if (!row?.googleRefreshTokenEnc || !row.gmailAddress || !position) {
            return null;
        }

        const refreshToken = this.box.open(row.googleRefreshTokenEnc, tokenContext(modelId));

        // Not treated as lost access: a wrong key in the environment would disconnect every model.
        if (refreshToken === null) {
            throw new Error("The stored Google token cannot be decrypted; was TOKEN_ENCRYPTION_KEY changed?");
        }

        return {
            refreshToken,
            position,
            gmailAddress: row.gmailAddress,
            chatId: row.telegramChatId === null ? null : Number(row.telegramChatId),
        };
    }

    async savePosition(modelId: string, position: MailboxPosition): Promise<void> {
        await this.db.fashionModel.update({
            where: { id: modelId },
            data: { gmailHistoryId: position.historyId, gmailSyncedAt: position.syncedAt },
        });
    }

    async disconnect(modelId: string): Promise<void> {
        await this.db.fashionModel.update({ where: { id: modelId }, data: { googleRefreshTokenEnc: null } });
    }
}

/** Ties a token to its model, so that it is useless in another row. */
function tokenContext(modelId: string): string {
    return `google-refresh-token:${modelId}`;
}

function toPosition(row: { gmailHistoryId: string | null; gmailSyncedAt: Date | null }): MailboxPosition | null {
    return row.gmailHistoryId !== null && row.gmailSyncedAt !== null
        ? { historyId: row.gmailHistoryId, syncedAt: row.gmailSyncedAt }
        : null;
}
