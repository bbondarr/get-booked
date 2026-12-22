import { expect, test } from "@jest/globals";
import { isBusinessException } from "../../../../../src/CleanCode/Shared/Contract/exceptions.js";
import { ModelNotFoundException } from "../../../../../src/CleanCode/UseCases/ProcessCastingEmail/processCastingEmail.exceptions.js";

test("a business exception carries its class name and discriminant", () => {
    const error = new ModelNotFoundException("m1");
    expect(error).toBeInstanceOf(ModelNotFoundException);
    expect(error).toMatchObject({ name: "ModelNotFoundException", exception: "ModelNotFound", modelId: "m1" });
    expect(isBusinessException(error)).toBe(true);
});

test("other errors and look-alike objects are not business exceptions", () => {
    expect(isBusinessException(new Error("boom"))).toBe(false);
    expect(isBusinessException({ exception: "ModelNotFound" })).toBe(false);
});
