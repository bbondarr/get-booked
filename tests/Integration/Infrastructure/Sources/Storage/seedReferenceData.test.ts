import { afterAll, beforeAll, beforeEach, expect, test } from "@jest/globals";
import { seedReferenceData } from "../../../../../src/Infrastructure/Sources/Storage/seedReferenceData.js";
import { createTestDatabase, type TestDatabase } from "../../../../support/database/createTestDatabase.js";

let database: TestDatabase;

beforeAll(async () => {
    database = await createTestDatabase();
});
beforeEach(() => database.clear());
afterAll(() => database.close());

test("creates agency and model once; running it again updates the model's settings", async () => {
    const first = await seedReferenceData(database.db, { modelName: "M", timezone: "Europe/Rome", language: "en" });
    const second = await seedReferenceData(database.db, { modelName: "M", timezone: "Europe/Paris", language: "it" });

    expect(first.modelCreated).toBe(true);
    expect(second).toEqual({ ...first, modelCreated: false });
    await expect(database.db.agency.findMany()).resolves.toMatchObject([
        { emailDomain: "fashionmodel.it", template: "fashionmodel-v1" },
    ]);
    await expect(database.db.fashionModel.findMany()).resolves.toMatchObject([
        { timezone: "Europe/Paris", language: "it" },
    ]);
});
