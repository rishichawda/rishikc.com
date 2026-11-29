// The visitor's choice about analytics cookies, kept in localStorage. Storage can be missing or blocked
// (private windows, site data off), so every read and write is guarded and a failure reads as "no choice yet".
export type Consent = "granted" | "denied";

export const CONSENT_KEY = "analytics-consent";

export function readConsent(storage: Pick<Storage, "getItem"> | null): Consent | null {
	try {
		const value = storage?.getItem(CONSENT_KEY);
		return value === "granted" || value === "denied" ? value : null;
	} catch {
		return null;
	}
}

export function writeConsent(storage: Pick<Storage, "setItem"> | null, value: Consent): void {
	try {
		storage?.setItem(CONSENT_KEY, value);
	} catch {
		// Without storage the choice lasts until the next page load, and the banner asks again.
	}
}
