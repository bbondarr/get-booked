/** Domain of a From header, in lower case: `Tina <tina@Fashionmodel.it>` → `fashionmodel.it`. Empty when there is none. */
export function emailDomain(address: string): string {
    const match = /@([^@>\s]+)>?\s*$/.exec(address.trim());

    return (match?.[1] ?? "").toLowerCase();
}
