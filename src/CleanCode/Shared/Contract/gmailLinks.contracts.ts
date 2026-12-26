export interface GmailLinksInterface {
    /** Address of Google's consent page. Stops working after a while; the bot hands out new ones. */
    connectLink(input: { readonly modelId: string; readonly gmailAddress: string }): string;
}
