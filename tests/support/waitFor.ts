export async function waitFor(condition: () => boolean | Promise<boolean>, timeoutMs = 20_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;

    while (!(await condition())) {
        if (Date.now() > deadline) {
            throw new Error("Timed out");
        }

        await new Promise((resolve) => setTimeout(resolve, 20));
    }
}
