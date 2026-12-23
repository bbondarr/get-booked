import type { NotificationStoreInterface } from "../../../CleanCode/UseCases/NotifyModel/notifyModel.contracts.js";
import type { CastingNotification } from "../../../CleanCode/UseCases/NotifyModel/notifyModel.types.js";
import type { Database } from "./createPrismaClient.js";
import { isUuid } from "./isUuid.js";

export class PrismaNotificationStore implements NotificationStoreInterface {
    constructor(private readonly db: Database) {}

    async findNotification(castingId: string): Promise<CastingNotification | null> {
        if (!isUuid(castingId)) {
            return null;
        }

        const row = await this.db.casting.findUnique({
            where: { id: castingId },
            include: { model: true, brand: true, bookingAgent: true, slots: { orderBy: { slotNo: "asc" } } },
        });

        if (!row) {
            return null;
        }

        return {
            modelId: row.modelId,
            chatId: row.model.telegramChatId === null ? null : Number(row.model.telegramChatId),
            messageId: row.telegramMessageId === null ? null : Number(row.telegramMessageId),
            card: {
                brandName: row.brand.name,
                dateFrom: row.dateFrom.toISOString().slice(0, 10),
                dateTo: row.dateTo.toISOString().slice(0, 10),
                slots: row.slots.map(({ startsAt, endsAt }) => ({ startsAt, endsAt })),
                timezone: row.model.timezone,
                address: row.address,
                client: row.client,
                contact: row.contact,
                askFor: row.askFor,
                note: row.note,
                bookerName: row.bookingAgent?.name ?? null,
            },
        };
    }

    async saveMessageId(castingId: string, messageId: number): Promise<void> {
        await this.db.casting.update({ where: { id: castingId }, data: { telegramMessageId: BigInt(messageId) } });
    }
}
