import type {
    Agency,
    FashionModel,
} from "../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.types.js";
import { castingStoreContract } from "../../support/storage/castingStoreContract.js";
import { InMemoryCastingStore } from "../../support/storage/InMemoryCastingStore.js";

const model = (n: number): FashionModel => ({
    id: `00000000-0000-4000-8000-00000000000${n}`,
    name: `Model ${n}`,
    timezone: "Europe/Rome",
    language: "en",
});
const agency = (n: number): Agency => ({
    id: `agency-${n}`,
    name: `Agency ${n}`,
    emailDomain: `agency${n}.example`,
    template: "fashion",
});

castingStoreContract(() => {
    const models = [model(1), model(2)] as const;
    const agencies = [agency(1), agency(2)] as const;

    return Promise.resolve({ store: new InMemoryCastingStore(models, agencies), models, agencies });
});
