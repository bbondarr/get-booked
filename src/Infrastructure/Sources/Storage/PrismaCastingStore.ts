import type {
    CastingMatchKey,
    CastingStoreInterface,
} from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.contracts.js";
import type {
    Agency,
    FashionModel,
    IncomingCastingEmail,
    NewCasting,
} from "../../../CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import { calendarDate } from "../../../CleanCode/Shared/Domain/localTime.js";
import type { Database } from "./createPrismaClient.js";
import type { Prisma } from "./generated/prisma/client.js";
import { toAgency, toFashionModel } from "./mappers/castingMappers.js";

type Tx = Prisma.TransactionClient;

export class PrismaCastingStore implements CastingStoreInterface {
    constructor(private readonly db: Database) {}

    async findModel(modelId: string): Promise<FashionModel | null> {
        if (!isUuid(modelId)) {
            return null;
        }
        const row = await this.db.fashionModel.findUnique({ where: { id: modelId } });
        return row ? toFashionModel(row) : null;
    }

    async findAgencyByEmailDomain(domain: string): Promise<Agency | null> {
        const row = await this.db.agency.findUnique({ where: { emailDomain: domain } });
        return row ? toAgency(row) : null;
    }

    async hasSourceEmail(modelId: string, messageId: string): Promise<boolean> {
        const row = await this.db.sourceEmail.findUnique({
            where: { modelId_gmailMessageId: { modelId, gmailMessageId: messageId } },
            select: { id: true },
        });
        return row !== null;
    }

    async findMatchingCasting(key: CastingMatchKey): Promise<string | null> {
        const row = await this.db.casting.findFirst({
            where: {
                modelId: key.modelId,
                agencyId: key.agencyId,
                client: { equals: key.client.trim(), mode: "insensitive" },
                dateFrom: calendarDate(key.dateFrom),
                status: "active",
                slots: { some: { slotNo: 1, startsAt: key.firstSlotStartsAt } },
            },
            orderBy: { createdAt: "asc" },
            select: { id: true },
        });
        return row?.id ?? null;
    }

    async recordEmail(email: IncomingCastingEmail, castings: readonly NewCasting[]): Promise<readonly string[]> {
        return this.db.$transaction(async (tx) => {
            const source = await tx.sourceEmail.create({
                data: {
                    modelId: email.modelId,
                    gmailMessageId: email.messageId,
                    fromAddress: email.fromAddress,
                    subject: email.subject,
                    body: email.body,
                    pdfFilename: email.pdf.filename,
                    pdf: new Uint8Array(email.pdf.bytes),
                    receivedAt: email.receivedAt,
                },
                select: { id: true },
            });

            const ids: string[] = [];
            for (const casting of castings) {
                ids.push(await createCasting(tx, casting, source.id));
            }
            return ids;
        });
    }
}

async function createCasting(tx: Tx, casting: NewCasting, sourceEmailId: string): Promise<string> {
    const bookingAgent = casting.bookerName
        ? await tx.bookingAgent.upsert({
              where: { agencyId_name: { agencyId: casting.agencyId, name: casting.bookerName } },
              create: { agencyId: casting.agencyId, name: casting.bookerName, emails: [] },
              update: {},
              select: { id: true },
          })
        : null;

    const brand = await tx.brand.upsert({
        where: { normalizedName: casting.brand.normalizedName },
        create: { name: casting.brand.name, normalizedName: casting.brand.normalizedName },
        update: {},
        select: { id: true },
    });

    const created = await tx.casting.create({
        data: {
            modelId: casting.modelId,
            agencyId: casting.agencyId,
            bookingAgentId: bookingAgent?.id ?? null,
            brandId: brand.id,
            sourceEmailId,
            dateFrom: calendarDate(casting.dateFrom),
            dateTo: calendarDate(casting.dateTo),
            address: casting.address,
            client: casting.client,
            contact: casting.contact,
            askFor: casting.askFor,
            note: casting.note,
            pdfBuiltAt: casting.pdfBuiltAt,
            slots: {
                create: casting.slots.map((slot) => ({
                    slotNo: slot.slotNo,
                    startsAt: slot.startsAt,
                    endsAt: slot.endsAt,
                })),
            },
        },
        select: { id: true },
    });
    return created.id;
}

function isUuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
