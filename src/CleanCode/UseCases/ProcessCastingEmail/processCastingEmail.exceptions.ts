import { BusinessException } from "../../Shared/Contract/exceptions.js";

export class ModelNotFoundException extends BusinessException {
    readonly exception = "ModelNotFound";

    constructor(readonly modelId: string) {
        super(`Model ${modelId} does not exist`);
    }
}

export class UnknownAgencyException extends BusinessException {
    readonly exception = "UnknownAgency";

    constructor(readonly emailDomain: string) {
        super(`No agency is registered for email domain "${emailDomain}"`);
    }
}

export class UnrecognisedBookingDocumentException extends BusinessException {
    readonly exception = "UnrecognisedBookingDocument";

    constructor(
        readonly reason: string,
        readonly template?: string
    ) {
        super(`PDF does not match the booking template: ${reason}`);
    }
}
