import { BusinessException } from "../../Shared/Contract/exceptions.js";

export class BrandNotFoundException extends BusinessException {
    readonly exception = "BrandNotFound";

    constructor(readonly brandId: string) {
        super(`Brand ${brandId} does not exist`);
    }
}

export class BrandNotIdentifiedException extends BusinessException {
    readonly exception = "BrandNotIdentified";

    constructor(readonly brandName: string) {
        super(`No brand or company called "${brandName}" could be identified`);
    }
}

/** Technical, not a business outcome: the account may well exist, so it is worth reading again later. */
export class InstagramUnavailableError extends Error {
    override readonly name = "InstagramUnavailableError";

    constructor(
        readonly handle: string,
        cause: unknown
    ) {
        super(`Could not read the Instagram profile ${handle}`, { cause });
    }
}
