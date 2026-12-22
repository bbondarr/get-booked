import { randomUUID } from "node:crypto";
import { brandStoreContract } from "../../support/storage/brandStoreContract.js";
import { InMemoryBrandStore } from "../../support/storage/InMemoryBrandStore.js";

brandStoreContract(() => {
    const brandId = randomUUID();
    const store = new InMemoryBrandStore([{ id: brandId, name: "Vela", research: null, researchedAt: null }]);

    return Promise.resolve({ store, brandId });
});
