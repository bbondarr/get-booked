/** How far a mailbox has been read (D6). */
export interface MailboxPosition {
    /** Gmail's number of the last change that was read. */
    readonly historyId: string;
    /** Everything that arrived before this was read. Used when Gmail no longer knows `historyId`. */
    readonly syncedAt: Date;
}
