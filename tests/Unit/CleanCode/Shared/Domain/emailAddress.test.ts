import { expect, test } from "@jest/globals";
import { emailDomain } from "../../../../../src/CleanCode/Shared/Domain/emailAddress.js";

test.each([
    ["tina@fashionmodel.it", "fashionmodel.it"],
    ["Tina <tina@FashionModel.it>", "fashionmodel.it"],
    ['"tina@fashionmodel.it" <x@evil.example>', "evil.example"],
    ["tina@fashionmodel.it.evil.example", "fashionmodel.it.evil.example"],
    ["nobody", ""],
])("reads the domain of %j", (address, domain) => {
    expect(emailDomain(address)).toBe(domain);
});
