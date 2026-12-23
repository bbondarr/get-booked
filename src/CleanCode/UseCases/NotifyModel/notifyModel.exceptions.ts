import { BusinessException } from "../../Shared/Contract/exceptions.js";

export class CastingNotFoundException extends BusinessException {
    readonly exception = "CastingNotFound";

    constructor(readonly castingId: string) {
        super(`Casting ${castingId} does not exist`);
    }
}
