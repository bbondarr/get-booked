// `testPostgres` is declared in globalSetup.ts. Node loads this file natively, so it cannot import "./globalSetup.js".

export default async function globalTeardown(): Promise<void> {
    await globalThis.testPostgres?.stop();
}
