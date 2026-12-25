import { BusinessException } from "../../Shared/Contract/exceptions.js";

/** The owner has to give access again: it was withdrawn, or expired (e.g. after a password change). */
export class GmailAccessLostException extends BusinessException {
    readonly exception = "GmailAccessLost";

    constructor() {
        super("Google no longer gives access to this mailbox");
    }
}

export class PdfTooLargeException extends BusinessException {
    readonly exception = "PdfTooLarge";

    constructor(readonly sizeBytes: number) {
        super(`The PDF has ${sizeBytes} bytes, which is too large to process`);
    }
}
