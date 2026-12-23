import { afterAll, beforeAll, beforeEach, expect, test } from "@jest/globals";
import { seedAgencies } from "../../../../../src/Infrastructure/Sources/Storage/seedAgencies.js";
import { createTestDatabase, type TestDatabase } from "../../../../support/database/createTestDatabase.js";

let database: TestDatabase;

beforeAll(async () => {
    database = await createTestDatabase();
});
beforeEach(() => database.clear());
afterAll(() => database.close());

test("creates the agencies once, repairs them when run again, and creates no models", async () => {
    await seedAgencies(database.db);
    const [first] = await database.db.agency.findMany();
    await database.db.agency.updateMany({ data: { name: "Old name" } });
    await seedAgencies(database.db);

    await expect(database.db.agency.findMany()).resolves.toEqual([first]);
    expect(first).toMatchObject({ name: "Fashion", emailDomain: "fashionmodel.it", template: "fashionmodel-v1" });
    await expect(database.db.fashionModel.count()).resolves.toBe(0);
});
