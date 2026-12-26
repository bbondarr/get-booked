// Failures that a person has to look at (D24). The model's own chat never sees them.

export interface AdminAlert {
    /** What failed, e.g. "PDF rejected". */
    readonly step: string;
    /** Email or casting id, to find it again. */
    readonly reference: string;
    readonly error: unknown;
}

export interface AdminAlertsInterface {
    /** Never throws: a failing alert must not hide the failure it reports. */
    sendAlert(alert: AdminAlert): Promise<void>;
}
