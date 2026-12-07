import { db } from './db';
import { parseCRSHtml } from './parser';
import { batchLetterUrl } from './term';
import type { Course, Section } from './types';

/** Progress tick for the fetch UI. `done` counts completed pages. */
export interface CourseFetchProgress {
	done: number;
	total: number;
	label: string;
}

export interface CourseFetchError {
	name: string;
	message: string;
}

export interface FetchCoursesOptions {
	names: string[];
	termCode: string;
	sourceUrl?: string;
	onProgress?: (progress: CourseFetchProgress) => void;
}

export interface FetchCoursesResult {
	/** Courses created or updated by this fetch, in input order. */
	added: Course[];
	errors: CourseFetchError[];
}

function normalizeCourseName(name: string): string {
	return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function errorMessage(error: unknown): string {
	return error instanceof Error && error.message ? error.message : 'Unknown error';
}

/** Match a section code against a course name ("Eng 13 WFU-3" ← "Eng 13"). */
function matchesCourse(section: Section, name: string): boolean {
	const nameWords = normalizeCourseName(name).split(' ');
	const codeWords = section.code.trim().replace(/\s+/g, ' ').toLowerCase().split(' ');
	return codeWords.slice(0, nameWords.length).join(' ') === nameWords.join(' ');
}

async function fetchPage(url: string): Promise<string> {
	const response = await fetch('/api/fetch-crs', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ url })
	});
	if (!response.ok) {
		let message = `CRS page request failed (${response.status}).`;
		try {
			const problem = (await response.json()) as { message?: unknown } | null;
			if (problem && typeof problem.message === 'string' && problem.message) {
				message = problem.message;
			}
		} catch {
			// Non-JSON error body: keep the status message.
		}
		throw new Error(message);
	}
	const data = (await response.json()) as { html?: unknown } | null;
	if (!data || typeof data.html !== 'string' || data.html.length === 0) {
		throw new Error('CRS returned an empty page.');
	}
	return data.html;
}

interface UpsertState {
	byName: Map<string, Course>;
	usedIds: Set<string>;
}

/**
 * Persist one fetched course under its normalized name. Existing CRNs keep
 * their manual `excluded` flag and the course keeps its id and priority.
 */
async function upsertCourse(
	name: string,
	sections: Section[],
	pageUrl: string,
	scrapedAt: number,
	state: UpsertState
): Promise<Course> {
	const key = normalizeCourseName(name);
	const current = state.byName.get(key);

	const merged = sections.map((fresh) => {
		const old = current?.sections.find((section) => section.crn === fresh.crn);
		return old ? { ...fresh, excluded: old.excluded } : fresh;
	});

	let id = current?.id;
	if (!id) {
		const base = key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'course';
		id = base;
		for (let n = 2; state.usedIds.has(id); n++) id = `${base}-${n}`;
	}

	const course: Course = {
		id,
		name: current?.name ?? name,
		sections: merged,
		sourceUrl: pageUrl,
		scrapedAt,
		priority: current?.priority ?? 0
	};
	await db.courses.put(course);
	state.byName.set(key, course);
	state.usedIds.add(course.id);
	return course;
}

/**
 * Fetch one course list from a given schedule URL, or batch-fetch by first
 * letter (M, T, W, …) for `termCode` when no URL is supplied. Courses are
 * upserted by normalized name, so fetching one twice updates it instead of
 * duplicating it. A failing course or page does not stop the rest.
 */
export async function fetchCourses({
	names,
	termCode,
	sourceUrl,
	onProgress
}: FetchCoursesOptions): Promise<FetchCoursesResult> {
	const added: Course[] = [];
	const errors: CourseFetchError[] = [];

	// Dedupe input by normalized name, keeping the first spelling and order.
	const wanted: string[] = [];
	const seen = new Set<string>();
	for (const raw of names) {
		const name = raw.trim().replace(/\s+/g, ' ');
		if (!name) continue;
		const key = normalizeCourseName(name);
		if (seen.has(key)) continue;
		seen.add(key);
		wanted.push(name);
	}
	if (wanted.length === 0) return { added, errors };

	const existing = await db.courses.toArray();
	const state: UpsertState = {
		byName: new Map(existing.map((course) => [normalizeCourseName(course.name), course])),
		usedIds: new Set(existing.map((course) => course.id))
	};

	if (sourceUrl && sourceUrl.trim()) {
		const url = sourceUrl.trim();
		onProgress?.({ done: 0, total: 1, label: 'Fetching page…' });
		try {
			const sections = parseCRSHtml(await fetchPage(url));
			const scrapedAt = Date.now();
			for (const name of wanted) {
				const matched = sections.filter((section) => matchesCourse(section, name));
				if (matched.length === 0) {
					errors.push({ name, message: 'Not found in the fetched page.' });
					continue;
				}
				try {
					added.push(await upsertCourse(name, matched, url, scrapedAt, state));
				} catch (error) {
					errors.push({ name, message: errorMessage(error) });
				}
			}
		} catch (error) {
			const message = errorMessage(error);
			for (const name of wanted) errors.push({ name, message });
		}
		onProgress?.({ done: 1, total: 1, label: 'Fetched page.' });
	} else {
		const byLetter = new Map<string, string[]>();
		for (const name of wanted) {
			const letter = name[0]?.toUpperCase() ?? '';
			if (!/^[A-Z]$/.test(letter)) {
				errors.push({ name, message: 'Course name must start with a letter.' });
				continue;
			}
			const group = byLetter.get(letter);
			if (group) group.push(name);
			else byLetter.set(letter, [name]);
		}

		const letters = [...byLetter.keys()];
		let done = 0;
		for (const letter of letters) {
			const pageUrl = batchLetterUrl(termCode, letter);
			onProgress?.({
				done,
				total: letters.length,
				label: `Fetching page ${done + 1} of ${letters.length}…`
			});

			const group = byLetter.get(letter) ?? [];
			try {
				const sections = parseCRSHtml(await fetchPage(pageUrl));
				const scrapedAt = Date.now();
				for (const name of group) {
					const matched = sections.filter((section) => matchesCourse(section, name));
					if (matched.length === 0) {
						errors.push({ name, message: 'Not found in the fetched page.' });
						continue;
					}
					try {
						added.push(await upsertCourse(name, matched, pageUrl, scrapedAt, state));
					} catch (error) {
						errors.push({ name, message: errorMessage(error) });
					}
				}
			} catch (error) {
				const message = errorMessage(error);
				for (const name of group) errors.push({ name, message });
			}

			done++;
			onProgress?.({
				done,
				total: letters.length,
				label: `Fetched page ${done} of ${letters.length}.`
			});
		}
	}

	const order = new Map(wanted.map((name, index) => [normalizeCourseName(name), index] as const));
	const rank = (name: string) => order.get(normalizeCourseName(name)) ?? Number.MAX_SAFE_INTEGER;
	added.sort((a, b) => rank(a.name) - rank(b.name));
	errors.sort((a, b) => rank(a.name) - rank(b.name));
	return { added, errors };
}
