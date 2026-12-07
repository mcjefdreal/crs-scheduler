/**
 * CRS term codes: `1` + four-digit AY start year + semester digit
 * (1 = First semester, 2 = Second semester, 4 = Midyear).
 * Example: `120251` = First Semester AY 2025-2026.
 */

export type TermSeason = 1 | 2 | 4;

export interface TermParts {
	ayStart: number;
	season: TermSeason;
}

export const TERM_CODE_STORAGE_KEY = 'termCode';

export const TERM_SEASONS: ReadonlyArray<{ value: TermSeason; label: string }> = [
	{ value: 1, label: 'First sem' },
	{ value: 2, label: 'Second sem' },
	{ value: 4, label: 'Midyear' }
];

const TERM_CODE_PATTERN = /^1(20\d{2})([124])$/;
const BATCH_URL_PATTERN = /^https?:\/\/crs\.upd\.edu\.ph\/schedule\/(\d{6})\/([A-Z])\/?$/;

/** `1` + AY start year + season digit. */
export function buildTermCode(ayStart: number, season: TermSeason): string {
	return `1${ayStart}${season}`;
}

/** Parse a trimmed term code; anything malformed returns `null`. */
export function parseTermCode(code: string): TermParts | null {
	const match = TERM_CODE_PATTERN.exec(code.trim());
	if (!match) return null;
	return { ayStart: Number(match[1]), season: Number(match[2]) as TermSeason };
}

/** Strict check with no trimming, usable as a type guard. */
export function isTermCode(code: unknown): code is string {
	return typeof code === 'string' && TERM_CODE_PATTERN.test(code);
}

/** The academic year starts in August. */
export function currentAyStart(now: Date = new Date()): number {
	const year = now.getFullYear();
	return now.getMonth() >= 7 ? year : year - 1;
}

/**
 * Best-guess term for the current date: Jan-May second semester, Jun-Jul
 * midyear, Aug-Dec first semester of the new academic year.
 */
export function inferTermCode(now: Date = new Date()): string {
	const month = now.getMonth();
	const season: TermSeason = month >= 7 ? 1 : month >= 5 ? 4 : 2;
	return buildTermCode(currentAyStart(now), season);
}

/** Human-readable label; invalid codes are returned unchanged. */
export function termLabel(code: string): string {
	const parts = parseTermCode(code);
	if (!parts) return code;
	if (parts.season === 1) return `First Semester AY ${parts.ayStart}-${parts.ayStart + 1}`;
	if (parts.season === 2) return `Second Semester AY ${parts.ayStart}-${parts.ayStart + 1}`;
	return `Midyear Term ${parts.ayStart + 1}`;
}

/** CRS batch-schedule URL for one first letter. */
export function batchLetterUrl(termCode: string, letter: string): string {
	return `https://crs.upd.edu.ph/schedule/${termCode}/${letter.toUpperCase()}`;
}

/** Read a CRS batch-schedule URL into its term and letter. */
export function parseBatchUrl(url: string): { termCode: string; letter: string } | null {
	const match = BATCH_URL_PATTERN.exec(url.trim());
	if (!match || !isTermCode(match[1])) return null;
	return { termCode: match[1], letter: match[2] };
}

/** Point a batch-schedule URL at another term; non-batch URLs return `null`. */
export function retargetBatchUrl(url: string, termCode: string): string | null {
	const parsed = parseBatchUrl(url);
	if (!parsed || !isTermCode(termCode)) return null;
	return batchLetterUrl(termCode, parsed.letter);
}
