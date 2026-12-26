import { expect, test } from "@jest/globals";
import { isSameGmailAccount, parseGmailAddress } from "../../../../../src/CleanCode/Shared/Domain/gmailAddress.js";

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

test.each([
    ["anna.b@gmail.com", "AnnaB@googlemail.com", true],
    ["anna@gmail.com", "annab@gmail.com", false],
    ["anna.b@agency.example", "annab@agency.example", false],
    ["anna@gmail.com", "anna@agency.example", false],
])("compares the accounts %s and %s", (first, second, same) => {
    expect(isSameGmailAccount(first, second)).toBe(same);
});
