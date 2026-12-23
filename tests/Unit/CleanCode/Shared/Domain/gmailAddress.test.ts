import { expect, test } from "@jest/globals";
import { parseGmailAddress } from "../../../../../src/CleanCode/Shared/Domain/gmailAddress.js";

test.each([
    ["anna.b1@gmail.com", "anna.b1@gmail.com"],
    ["  Anna.B@Gmail.com\n", "anna.b@gmail.com"],
    ["anna@googlemail.com", "anna@googlemail.com"],
])("accepts %j", (text, address) => {
    expect(parseGmailAddress(text)).toBe(address);
});

test.each([
    "",
    "anna",
    "anna@gmial.com",
    "anna@gmail.com.example",
    "anna@example.com",
    "anna b@gmail.com",
    "my address is anna@gmail.com",
    ".anna@gmail.com",
    "anna..b@gmail.com",
    "anna+castings@gmail.com",
    "@gmail.com",
])("rejects %j", (text) => {
    expect(parseGmailAddress(text)).toBeNull();
});
