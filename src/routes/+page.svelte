<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { browser } from '$app/environment';
	import {
		batchLetterUrl,
		clearResults,
		db,
		fetchCourses,
		generateSchedules,
		inferTermCode,
		isTermCode,
		loadResults,
		parseCRSHtml,
		retargetBatchUrl,
		saveResults,
		TERM_CODE_STORAGE_KEY,
		termLabel,
		type BusyState,
		type Course,
		type Schedule,
		type ScheduleOptions,
		type Section,
		type SortKey
	} from '$lib';
	import CourseRail from '$lib/components/CourseRail.svelte';
	import Dialog from '$lib/components/Dialog.svelte';
	import Notice from '$lib/components/Notice.svelte';
	import Preferences from '$lib/components/Preferences.svelte';
	import RefreshDiff from '$lib/components/RefreshDiff.svelte';
	import ResultsPanel from '$lib/components/ResultsPanel.svelte';
	import ScheduleCompare from '$lib/components/ScheduleCompare.svelte';
	import UndoBar from '$lib/components/UndoBar.svelte';

	type Tab = 'courses' | 'options' | 'results';
	type NoticeKind = 'info' | 'ok' | 'warn' | 'danger';

	interface DiffSection {
		crn: number;
		code: string;
		courseName: string;
	}

	interface DiffChanged extends DiffSection {
		slotsLeft: number;
		oldSlotsLeft: number;
		capacity: number;
		oldCapacity: number;
	}

	interface DiffPayload {
		added: DiffSection[];
		removed: DiffSection[];
		changed: DiffChanged[];
	}

	interface RefreshNotice {
		kind: NoticeKind;
		title: string;
		detail?: string;
		items: string[];
		review: boolean;
	}

	interface Snapshot {
		courses: Course[];
		schedules: Schedule[];
		examined?: number;
		truncated: boolean;
		focusedId: string | null;
		compareIds: string[];
		restoredAt: number | null;
		lockedCrns: number[];
		enrolledCrns: number[];
		hasGenerated: boolean;
	}

	interface SectionEntry {
		courseId: string;
		courseName: string;
		section: Section;
	}

	const TABS: ReadonlyArray<{ value: Tab; label: string }> = [
		{ value: 'courses', label: 'Courses' },
		{ value: 'options', label: 'Options' },
		{ value: 'results', label: 'Results' }
	];
	const COMPARE_CAP = 3;

	let innerWidth = $state(1280);
	let activeTab = $state<Tab>('courses');

	let courses = $state<Course[]>([]);
	let termCode = $state(inferTermCode());
	let courseName = $state('');
	let courseNameError = $state('');
	let fetchState = $state<BusyState>({ kind: 'idle', message: '' });
	let refreshState = $state<BusyState>({ kind: 'idle', message: '' });
	let isGenerating = $state(false);

	let schedules = $state<Schedule[]>([]);
	let examined = $state<number | undefined>(undefined);
	let truncated = $state(false);
	let focusedId = $state<string | null>(null);
	let compareIds = $state<string[]>([]);
	let filter = $state('');
	let sort = $state<SortKey>('fit');
	let restoredAt = $state<number | null>(null);
	let hasGenerated = $state(false);

	let earliestStartMin = $state<number | undefined>(undefined);
	let minGapMinutes = $state<number | undefined>(undefined);
	let daysOff = $state<number[]>([]);
	let excludedInstructors = $state<string[]>([]);
	let includeZeroSlot = $state(false);
	let lockedCrns = $state<number[]>([]);
	let enrolledCrns = $state<number[]>([]);
	let enrolledMissing = $state<number[]>([]);
	let prefsReady = $state(false);

	let undoState = $state<{ message: string; snapshot: Snapshot } | null>(null);

	let showInstructions = $state(false);
	let showCompare = $state(false);
	let showDiff = $state(false);
	let diffData = $state<DiffPayload>({ added: [], removed: [], changed: [] });
	let refreshNotice = $state<RefreshNotice | null>(null);
	let conflictNotice = $state('');
	let pageError = $state('');
	let announcement = $state('');

	const isMobile = $derived(innerWidth < 1024);
	const isFetching = $derived(fetchState.kind === 'running');
	const isRefreshing = $derived(refreshState.kind === 'running');
	const canGenerate = $derived(
		courses.length > 0 && !isGenerating && !isFetching && !isRefreshing
	);
	const totalSections = $derived(
		courses.reduce((sum, course) => sum + course.sections.length, 0)
	);
	const busy = $derived<BusyState>(
		isGenerating
			? { kind: 'running', message: 'Generating schedules…' }
			: isFetching
				? { kind: 'running', message: 'Fetching courses…' }
				: isRefreshing
					? { kind: 'running', message: 'Refreshing courses…' }
					: { kind: 'idle', message: '' }
	);
	const options = $derived.by<ScheduleOptions>(() => ({
		earliestStartMin,
		minGapMinutes,
		daysOff: daysOff.length > 0 ? [...daysOff] : undefined,
		lockedCrns: lockedCrns.length > 0 ? [...lockedCrns] : undefined,
		enrolledCrns: enrolledCrns.length > 0 ? [...enrolledCrns] : undefined,
		excludedInstructors: excludedInstructors.length > 0 ? [...excludedInstructors] : undefined,
		includeZeroSlot
	}));
	const enrolledSet = $derived(new Set(enrolledCrns));
	const enrolledMissingDetail = $derived.by(() => {
		if (enrolledMissing.length === 0) return '';
		const list = enrolledMissing.map((crn) => `Class Code ${crn}`).join(' and ');
		return enrolledMissing.length === 1
			? `${list} is marked enlisted but is not in your loaded courses. Unenlist it or refresh the course.`
			: `${list} are marked enlisted but are not in your loaded courses. Unenlist them or refresh the courses.`;
	});
	const compareSchedules = $derived(
		compareIds
			.map((id) => schedules.find((schedule) => schedule.id === id))
			.filter((schedule): schedule is Schedule => schedule !== undefined)
	);
	const restrictedSections = $derived.by<SectionEntry[]>(() =>
		courses.flatMap((course) =>
			course.sections
				.filter(
					(section) =>
						(section.restrictions.trim().length > 0 ||
							(section.quotas?.length ?? 0) > 0) &&
						!enrolledSet.has(section.crn)
				)
				.map((section) => ({ courseId: course.id, courseName: course.name, section }))
		)
	);
	const fullSections = $derived.by<SectionEntry[]>(() =>
		courses.flatMap((course) =>
			course.sections
				.filter(
					(section) =>
						section.slotsLeft === 0 &&
						!section.excluded &&
						!enrolledSet.has(section.crn)
				)
				.map((section) => ({ courseId: course.id, courseName: course.name, section }))
		)
	);

	$effect(() => {
		if (!browser || !prefsReady) return;
		const earliest = earliestStartMin;
		const gap = minGapMinutes;
		const zero = includeZeroSlot;
		if (earliest === undefined) localStorage.removeItem('earliestStartMin');
		else localStorage.setItem('earliestStartMin', String(earliest));
		if (gap === undefined) localStorage.removeItem('minGapMinutes');
		else localStorage.setItem('minGapMinutes', String(gap));
		localStorage.setItem('includeZeroSlot', String(zero));
	});

	$effect(() => {
		if (courseName.trim().length > 0 && courseNameError) courseNameError = '';
	});

	onMount(async () => {
		try {
			courses = await db.courses.toArray();
		} catch (error) {
			pageError = `Couldn’t load saved courses. ${errorText(error)}`;
		}
		loadPrefs();
		const stored = loadResults(courses, enrolledCrns);
		if (stored && stored.schedules.length > 0) {
			schedules = stored.schedules;
			examined = stored.examined;
			truncated = stored.truncated ?? false;
			focusedId = stored.schedules[0]?.id ?? null;
			restoredAt = stored.savedAt;
			hasGenerated = true;
			await revealResults();
			announce(
				`Restored ${stored.schedules.length} combinations from ${clockLabel(stored.savedAt)}.`
			);
		}
	});

	function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
		return `${count} ${count === 1 ? singular : pluralForm}`;
	}

	function errorText(error: unknown): string {
		return error instanceof Error && error.message ? error.message : 'Unknown error.';
	}

	function clockLabel(ms: number): string {
		return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
	}

	function announce(message: string): void {
		announcement = message;
	}

	/** Show the Results surface from its start, without animation. */
	async function revealResults(): Promise<void> {
		activeTab = 'results';
		await tick();
		if (browser) document.querySelector<HTMLElement>('.canvas')?.scrollTo(0, 0);
	}

	function readJson<T>(key: string, fallback: T): T {
		const raw = localStorage.getItem(key);
		if (!raw) return fallback;
		try {
			return JSON.parse(raw) as T;
		} catch {
			return fallback;
		}
	}

	function readNumber(key: string): number | undefined {
		const raw = localStorage.getItem(key);
		if (raw === null || raw === '' || raw === 'undefined' || raw === 'null') return undefined;
		const value = Number(raw);
		return Number.isFinite(value) ? value : undefined;
	}

	function loadPrefs(): void {
		if (!browser) return;
		earliestStartMin = readNumber('earliestStartMin');
		minGapMinutes = readNumber('minGapMinutes');

		const storedDays = readJson<number[]>('daysOff', []);
		daysOff = Array.isArray(storedDays)
			? storedDays.filter((day) => Number.isInteger(day) && day >= 0 && day <= 5)
			: [];

		const storedInstructors = readJson<string[]>('excludedInstructors', []);
		excludedInstructors = Array.isArray(storedInstructors)
			? storedInstructors.filter((name) => typeof name === 'string' && name.trim().length > 0)
			: [];

		const storedLocks = readJson<number[]>('lockedCrns', []);
		lockedCrns = Array.isArray(storedLocks)
			? storedLocks.filter((crn) => Number.isFinite(crn))
			: [];

		const storedEnrolled = readJson<number[]>('enrolledCrns', []);
		enrolledCrns = Array.isArray(storedEnrolled)
			? [...new Set(storedEnrolled.filter((crn) => Number.isInteger(crn)))]
			: [];

		// Migrate the retired view toggle once, then drop both legacy keys.
		const legacyZero = localStorage.getItem('showZeroSlot');
		const storedZero = localStorage.getItem('includeZeroSlot');
		if (storedZero !== null) {
			includeZeroSlot = storedZero === 'true';
		} else if (legacyZero === 'true') {
			includeZeroSlot = true;
			localStorage.setItem('includeZeroSlot', 'true');
		}
		if (legacyZero !== null) localStorage.removeItem('showZeroSlot');
		localStorage.removeItem('showExcluded');

		const storedTerm = localStorage.getItem(TERM_CODE_STORAGE_KEY);
		if (isTermCode(storedTerm)) {
			termCode = storedTerm;
		} else {
			localStorage.removeItem(TERM_CODE_STORAGE_KEY);
			termCode = inferTermCode();
		}

		prefsReady = true;
	}

	function setTerm(code: string): void {
		if (!isTermCode(code) || code === termCode) return;
		termCode = code;
		localStorage.setItem(TERM_CODE_STORAGE_KEY, code);
		fetchState = { kind: 'idle', message: '' };
		refreshState = { kind: 'idle', message: '' };
		refreshNotice = null;
		announce(`Term set to ${termLabel(code)}.`);
	}

	function saveDaysOff(): void {
		localStorage.setItem('daysOff', JSON.stringify(daysOff));
	}

	function saveInstructors(): void {
		localStorage.setItem('excludedInstructors', JSON.stringify(excludedInstructors));
	}

	function saveLocks(): void {
		localStorage.setItem('lockedCrns', JSON.stringify(lockedCrns));
	}

	function saveEnrolled(): void {
		localStorage.setItem('enrolledCrns', JSON.stringify(enrolledCrns));
	}

	function toggleDayOff(day: number): void {
		daysOff = daysOff.includes(day) ? daysOff.filter((value) => value !== day) : [...daysOff, day];
		saveDaysOff();
	}

	function addInstructor(name: string): void {
		const trimmed = name.trim();
		if (!trimmed) return;
		if (excludedInstructors.some((value) => value.toLowerCase() === trimmed.toLowerCase())) return;
		excludedInstructors = [...excludedInstructors, trimmed];
		saveInstructors();
	}

	function removeInstructor(name: string): void {
		excludedInstructors = excludedInstructors.filter((value) => value !== name);
		saveInstructors();
	}

	function toggleLock(crn: number): void {
		const wasLocked = lockedCrns.includes(crn);
		lockedCrns = wasLocked
			? lockedCrns.filter((value) => value !== crn)
			: [...lockedCrns, crn];
		saveLocks();
		announce(wasLocked ? `Unlocked class code ${crn}.` : `Locked class code ${crn}.`);
	}

	function toggleEnrolled(crn: number): void {
		const wasEnrolled = enrolledCrns.includes(crn);
		takeSnapshot(
			wasEnrolled ? `Unmarked class code ${crn}.` : `Marked class code ${crn} as already enlisted.`
		);
		enrolledCrns = wasEnrolled
			? enrolledCrns.filter((value) => value !== crn)
			: [...enrolledCrns, crn];
		saveEnrolled();
		clearGenerated();
		conflictNotice = '';
		enrolledMissing = [];
		announce(wasEnrolled ? `Unmarked class code ${crn}.` : `Marked class code ${crn} as already enlisted.`);
	}

	function clearEnrolled(): void {
		if (enrolledCrns.length === 0) return;
		takeSnapshot(`Cleared ${plural(enrolledCrns.length, 'enlisted class code')}.`);
		enrolledCrns = [];
		saveEnrolled();
		clearGenerated();
		conflictNotice = '';
		announce('Cleared all enlisted class codes.');
	}

	function clearGenerated(): void {
		schedules = [];
		examined = undefined;
		truncated = false;
		focusedId = null;
		compareIds = [];
		restoredAt = null;
		hasGenerated = false;
		showCompare = false;
		enrolledMissing = [];
		clearResults();
	}

	function takeSnapshot(message: string): void {
		undoState = {
			message,
			snapshot: {
				courses: $state.snapshot(courses) as Course[],
				schedules: $state.snapshot(schedules) as Schedule[],
				examined,
				truncated,
				focusedId,
				compareIds: [...compareIds],
				restoredAt,
				lockedCrns: [...lockedCrns],
				enrolledCrns: [...enrolledCrns],
				hasGenerated
			}
		};
	}

	async function undoLast(): Promise<void> {
		const entry = undoState;
		if (!entry) return;
		undoState = null;
		// The snapshot lives in `$state`, so its contents are proxied again;
		// deep-clone before handing it to IndexedDB.
		const snapshot = $state.snapshot(entry.snapshot) as Snapshot;
		try {
			if (snapshot.courses.length > 0) await db.courses.bulkPut(snapshot.courses);
			const keptIds = new Set(snapshot.courses.map((course) => course.id));
			const currentIds = (await db.courses.toArray()).map((course) => course.id);
			const extraIds = currentIds.filter((id) => !keptIds.has(id));
			if (extraIds.length > 0) await db.courses.bulkDelete(extraIds);

			courses = await db.courses.toArray();
			schedules = snapshot.schedules;
			examined = snapshot.examined;
			truncated = snapshot.truncated;
			focusedId = snapshot.focusedId;
			compareIds = [...snapshot.compareIds];
			restoredAt = snapshot.restoredAt;
			lockedCrns = [...snapshot.lockedCrns];
			enrolledCrns = [...snapshot.enrolledCrns];
			hasGenerated = snapshot.hasGenerated;
			saveLocks();
			saveEnrolled();
			if (schedules.length > 0)
				saveResults(courses, schedules, { examined, truncated, enrolledCrns });
			else clearResults();
			announce('Restored the previous state.');
		} catch (error) {
			pageError = `Couldn’t undo the last change. ${errorText(error)}`;
			announce('Couldn’t undo the last change.');
		}
	}

	async function handleFetch(): Promise<void> {
		if (isFetching || isRefreshing || isGenerating) return;

		const names = courseName
			.split(',')
			.map((name) => name.trim())
			.filter(Boolean);
		if (names.length === 0) {
			courseNameError = 'Enter a course name.';
			return;
		}
		courseNameError = '';
		pageError = '';
		refreshNotice = null;
		fetchState = { kind: 'running', message: 'Fetching…', progress: { done: 0, total: 1 } };

		try {
			const result = await fetchCourses({
				names,
				termCode,
				onProgress: (progress) => {
					fetchState = {
						kind: 'running',
						message: progress.label,
						progress: { done: progress.done, total: progress.total }
					};
				}
			});
			courses = await db.courses.toArray();
			const items = result.errors.map((error) => `${error.name}: ${error.message}`);

			if (result.added.length > 0) {
				const sectionCount = result.added.reduce(
					(sum, course) => sum + course.sections.length,
					0
				);
				const summary = `Added ${sectionCount} ${sectionCount === 1 ? 'section' : 'sections'} across ${result.added.length} ${result.added.length === 1 ? 'course' : 'courses'}.`;
				undoState = null;
				clearGenerated();
				courseName = '';
				fetchState =
					items.length > 0
						? {
								kind: 'warn',
								message: summary,
								detail: `${plural(result.errors.length, 'course')} could not be fetched.`,
								items
							}
						: { kind: 'ok', message: summary };
				announce(summary);
			} else {
				const title = 'Nothing was fetched.';
				fetchState = {
					kind: 'error',
					message: title,
					detail: 'Check the course name and schedule URL, then try again.',
					items
				};
				announce(title);
			}
		} catch (error) {
			fetchState = {
				kind: 'error',
				message: 'Couldn’t reach CRS.',
				detail: errorText(error)
			};
			announce('Couldn’t reach CRS.');
		}
	}

	function normalizeName(value: string): string {
		return value.trim().replace(/\s+/g, ' ').toLowerCase();
	}

	/** Same prefix rule as `courseFetch`, so fetch and refresh match alike. */
	function sectionMatchesName(code: string, name: string): boolean {
		const nameWords = normalizeName(name).split(' ');
		const codeWords = code.trim().replace(/\s+/g, ' ').toLowerCase().split(' ');
		return codeWords.slice(0, nameWords.length).join(' ') === nameWords.join(' ');
	}

	async function handleRefresh(): Promise<void> {
		if (isRefreshing || isFetching || isGenerating || courses.length === 0) return;

		refreshNotice = null;
		pageError = '';
		showDiff = false;
		fetchState = { kind: 'idle', message: '' };

		const snapshotCourses = $state.snapshot(courses) as Course[];
		const oldSections = new Map<
			number,
			{ code: string; courseName: string; slotsLeft: number; capacity: number }
		>();
		for (const course of snapshotCourses) {
			for (const section of course.sections) {
				oldSections.set(section.crn, {
					code: section.code,
					courseName: course.name,
					slotsLeft: section.slotsLeft,
					capacity: section.capacity
				});
			}
		}

		const byName = new Map<string, Course>();
		for (const course of snapshotCourses) byName.set(normalizeName(course.name), course);

		const urlMap = new Map<string, string[]>();
		for (const course of snapshotCourses) {
			const letter = course.name.trim()[0]?.toUpperCase() ?? '';
			const storedUrl = course.sourceUrl?.trim() ?? '';
			const url = storedUrl
				? (retargetBatchUrl(storedUrl, termCode) ?? storedUrl)
				: /^[A-Z]$/.test(letter)
					? batchLetterUrl(termCode, letter)
					: '';
			if (!url) continue;
			const group = urlMap.get(url);
			if (group) group.push(course.name);
			else urlMap.set(url, [course.name]);
		}

		const total = urlMap.size;
		if (total === 0) return;

		let done = 0;
		let refreshed = 0;
		const errors: string[] = [];
		refreshState = { kind: 'running', message: 'Refreshing…', progress: { done: 0, total } };

		for (const [url, names] of urlMap) {
			refreshState = {
				kind: 'running',
				message: `Refreshing ${done + 1} of ${total}…`,
				progress: { done, total }
			};
			try {
				const response = await fetch('/api/fetch-crs', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ url })
				});
				if (!response.ok) throw new Error(`CRS page request failed (${response.status}).`);
				const data = (await response.json()) as { html?: unknown } | null;
				if (!data || typeof data.html !== 'string' || data.html.length === 0) {
					throw new Error('CRS returned an empty page.');
				}
				const sections = parseCRSHtml(data.html);

				for (const name of names) {
					const existing = byName.get(normalizeName(name));
					if (!existing) continue;
					const matched = sections.filter((section) =>
						sectionMatchesName(section.code, name)
					);
					const merged = matched.map((fresh) => {
						const old = existing.sections.find((section) => section.crn === fresh.crn);
						return old ? { ...fresh, excluded: old.excluded } : fresh;
					});
					const updated: Course = {
						...($state.snapshot(existing) as Course),
						sections: merged,
						sourceUrl: url,
						scrapedAt: Date.now()
					};
					await db.courses.put(updated);
					byName.set(normalizeName(name), updated);
					refreshed++;
				}
			} catch (error) {
				errors.push(`${url.split('/').pop()}: ${errorText(error)}`);
			}
			done++;
		}

		try {
			courses = await db.courses.toArray();
			undoState = null;

			const newSections = new Map<
				number,
				{ code: string; courseName: string; slotsLeft: number; capacity: number }
			>();
			for (const course of courses) {
				for (const section of course.sections) {
					newSections.set(section.crn, {
						code: section.code,
						courseName: course.name,
						slotsLeft: section.slotsLeft,
						capacity: section.capacity
					});
				}
			}

			const added: DiffSection[] = [];
			const removed: DiffSection[] = [];
			const changed: DiffChanged[] = [];

			for (const [crn, info] of newSections) {
				const previous = oldSections.get(crn);
				if (!previous) {
					added.push({ crn, code: info.code, courseName: info.courseName });
				} else if (
					info.slotsLeft !== previous.slotsLeft ||
					info.capacity !== previous.capacity
				) {
					changed.push({
						crn,
						code: info.code,
						courseName: info.courseName,
						slotsLeft: info.slotsLeft,
						oldSlotsLeft: previous.slotsLeft,
						capacity: info.capacity,
						oldCapacity: previous.capacity
					});
				}
			}
			for (const [crn, info] of oldSections) {
				if (!newSections.has(crn)) {
					removed.push({ crn, code: info.code, courseName: info.courseName });
				}
			}

			diffData = { added, removed, changed };
			const diffTotal = added.length + removed.length + changed.length;

			if (refreshed > 0) {
				const title = `Refreshed ${plural(refreshed, 'course')}.`;
				const detail =
					diffTotal > 0
						? `${added.length} added · ${removed.length} removed · ${changed.length} changed.`
						: 'No section changes.';
				refreshNotice = {
					kind: errors.length > 0 ? 'warn' : 'ok',
					title,
					detail,
					items: errors,
					review: diffTotal > 0
				};
				clearGenerated();
				announce(`${title} ${detail}`);
			} else {
				refreshNotice = {
					kind: 'danger',
					title: 'Refresh failed.',
					detail: 'No course could be refreshed.',
					items: errors,
					review: false
				};
				announce('Refresh failed.');
			}
		} catch (error) {
			pageError = `Couldn’t finish the refresh. ${errorText(error)}`;
			announce('Couldn’t finish the refresh.');
		} finally {
			refreshState = { kind: 'idle', message: '' };
		}
	}

	function conflictDetail(first: number, second: number): string {
		const firstEnrolled = enrolledCrns.includes(first);
		const secondEnrolled = enrolledCrns.includes(second);
		if (firstEnrolled && secondEnrolled) {
			return `Already-enlisted class codes ${first} and ${second} conflict. Unenlist one of them.`;
		}
		if (firstEnrolled || secondEnrolled) {
			const enrolled = firstEnrolled ? first : second;
			const locked = firstEnrolled ? second : first;
			return `Already-enlisted class code ${enrolled} conflicts with class code ${locked}. Unenlist ${enrolled} or unlock ${locked}.`;
		}
		return `Class Code ${first} and Class Code ${second} conflict. Unlock one of them to generate schedules.`;
	}

	async function handleGenerate(): Promise<void> {
		if (!canGenerate) return;
		isGenerating = true;
		hasGenerated = true;
		undoState = null;
		conflictNotice = '';
		pageError = '';

		try {
			// Let the button paint its disabled state before the synchronous DFS.
			await new Promise((resolve) => setTimeout(resolve, 0));
			const result = generateSchedules(courses, options);
			schedules = result.schedules;
			examined = result.examined;
			truncated = result.truncated ?? false;
			focusedId = result.schedules[0]?.id ?? null;
			compareIds = [];
			restoredAt = null;
			showCompare = false;

			if (result.schedules.length > 0) {
				saveResults(courses, schedules, { examined, truncated, enrolledCrns });
			} else {
				clearResults();
			}

			if (result.enrolledMissingCrns?.length) {
				enrolledMissing = [...result.enrolledMissingCrns];
				conflictNotice = '';
				const list = enrolledMissing.join(', ');
				announce(
					enrolledMissing.length === 1
						? `Enlisted class code ${list} is not in your loaded courses.`
						: `Enlisted class codes ${list} are not in your loaded courses.`
				);
			} else {
				enrolledMissing = [];
				if (result.lockedConflict && result.lockedConflictCrns) {
					const [first, second] = result.lockedConflictCrns;
					conflictNotice = conflictDetail(first, second);
				}
				const count = result.schedules.length;
				announce(`${count} ${count === 1 ? 'combination' : 'combinations'} generated.`);
			}

			await revealResults();
		} catch (error) {
			pageError = `Couldn’t generate schedules. ${errorText(error)}`;
			announce('Couldn’t generate schedules.');
		} finally {
			isGenerating = false;
		}
	}

	async function saveCoursePriority(id: string, priority: number): Promise<void> {
		try {
			await db.courses.update(id, { priority });
			courses = await db.courses.toArray();
		} catch (error) {
			pageError = `Couldn’t save the priority. ${errorText(error)}`;
		}
	}

	async function removeCourse(id: string): Promise<void> {
		const course = courses.find((entry) => entry.id === id);
		if (!course) return;
		takeSnapshot(`Removed ${course.name}.`);
		try {
			await db.courses.delete(id);
			courses = await db.courses.toArray();
			clearGenerated();
			announce(`Removed ${course.name}.`);
		} catch (error) {
			pageError = `Couldn’t remove ${course.name}. ${errorText(error)}`;
			announce(`Couldn’t remove ${course.name}.`);
		}
	}

	async function setSectionExcluded(
		courseId: string,
		crn: number,
		excluded: boolean
	): Promise<void> {
		const course = courses.find((entry) => entry.id === courseId);
		const section = course?.sections.find((entry) => entry.crn === crn);
		if (!course || !section || section.excluded === excluded) return;

		takeSnapshot(`${excluded ? 'Excluded' : 'Included'} ${section.code}.`);
		try {
			const updated = $state.snapshot(course) as Course;
			updated.sections = updated.sections.map((entry) =>
				entry.crn === crn ? { ...entry, excluded } : entry
			);
			await db.courses.put(updated);
			courses = await db.courses.toArray();
			clearGenerated();
			announce(`${excluded ? 'Excluded' : 'Included'} ${section.code}.`);
		} catch (error) {
			pageError = `Couldn’t update ${section.code}. ${errorText(error)}`;
			announce(`Couldn’t update ${section.code}.`);
		}
	}

	async function setAllSectionsExcluded(courseId: string, excluded: boolean): Promise<void> {
		const course = courses.find((entry) => entry.id === courseId);
		if (!course) return;
		const targetCount = course.sections.filter((entry) => entry.excluded !== excluded).length;
		if (targetCount === 0) return;

		takeSnapshot(
			`${excluded ? 'Excluded' : 'Included'} ${plural(targetCount, 'section')} in ${course.name}.`
		);
		try {
			const updated = $state.snapshot(course) as Course;
			updated.sections = updated.sections.map((entry) => ({ ...entry, excluded }));
			await db.courses.put(updated);
			courses = await db.courses.toArray();
			clearGenerated();
			announce(
				`${excluded ? 'Excluded' : 'Included'} ${plural(targetCount, 'section')} in ${course.name}.`
			);
		} catch (error) {
			pageError = `Couldn’t update ${course.name}. ${errorText(error)}`;
			announce(`Couldn’t update ${course.name}.`);
		}
	}

	async function excludeFromResults(section: Section): Promise<void> {
		const course = courses.find((entry) =>
			entry.sections.some((candidate) => candidate.crn === section.crn)
		);
		if (!course) return;
		await setSectionExcluded(course.id, section.crn, true);
	}

	function clearLocks(): void {
		if (lockedCrns.length === 0) return;
		takeSnapshot(`Cleared ${plural(lockedCrns.length, 'locked section')}.`);
		lockedCrns = [];
		saveLocks();
		announce('Cleared all locked sections.');
	}

	function toggleCompare(id: string): void {
		if (compareIds.includes(id)) {
			compareIds = compareIds.filter((existing) => existing !== id);
			return;
		}
		if (compareIds.length < COMPARE_CAP) compareIds = [...compareIds, id];
	}

	function openCompare(): void {
		if (compareSchedules.length >= 2) showCompare = true;
	}

	function handlePrint(): void {
		if (typeof window !== 'undefined') window.print();
	}

	async function focusCourseField(): Promise<void> {
		activeTab = 'courses';
		await tick();
		document.querySelector<HTMLInputElement>('#panel-courses input[type="text"]')?.focus();
	}

	function countFor(tab: Tab): number | null {
		if (tab === 'courses') return courses.length;
		if (tab === 'results') return schedules.length;
		return null;
	}

	function handleTabKey(event: KeyboardEvent, index: number): void {
		let next = index;
		if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
		else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = TABS.length - 1;
		else return;

		event.preventDefault();
		const tab = TABS[next];
		activeTab = tab.value;
		document.getElementById(`tab-${tab.value}`)?.focus();
	}
</script>

<svelte:window bind:innerWidth />

<p class="sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>

<a
	href="#main-content"
	class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xs focus:border focus:border-control-border focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink"
>
	Skip to content
</a>

<div class="app-shell">
	<header class="app-header">
		<div class="header-inner">
			<div class="brand">
				<span class="brand-mark" aria-hidden="true"></span>
				<h1 class="brand-title">CRS Scheduler</h1>
			</div>
			<button type="button" class="btn btn-quiet" onclick={() => (showInstructions = true)}>
				How it works
			</button>
		</div>
	</header>

	{#if isMobile}
		<nav class="app-tabs" aria-label="Workbench sections" data-print="hide">
			<div class="tabs" role="tablist" aria-label="Workbench sections">
				{#each TABS as tab, index (tab.value)}
					<button
						type="button"
						role="tab"
						class="tab"
						id={`tab-${tab.value}`}
						aria-selected={activeTab === tab.value}
						aria-controls={`panel-${tab.value}`}
						tabindex={activeTab === tab.value ? 0 : -1}
						onclick={() => (activeTab = tab.value)}
						onkeydown={(event) => handleTabKey(event, index)}
					>
						<span>{tab.label}</span>
						{#if countFor(tab.value) !== null}
							<span class="tab-count">{countFor(tab.value)}</span>
						{/if}
					</button>
				{/each}
			</div>
		</nav>
	{/if}

	<main id="main-content" tabindex="-1" class="app-main">
		{#if pageError}
			<div class="page-notice">
				<Notice
					kind="danger"
					title="Something went wrong"
					detail={pageError}
					ondismiss={() => (pageError = '')}
				/>
			</div>
		{/if}

		<div class="workbench">
			<aside
				class="app-rail"
				aria-label="Courses and options"
				data-print="hide"
				hidden={isMobile && activeTab === 'results'}
			>
				<div class="rail-scroll">
					{#if refreshNotice}
						<div class="rail-notice">
							<Notice
								kind={refreshNotice.kind}
								title={refreshNotice.title}
								detail={refreshNotice.detail}
								items={refreshNotice.items}
								action={refreshNotice.review
									? { label: 'Review', onclick: () => (showDiff = true) }
									: undefined}
								ondismiss={() => (refreshNotice = null)}
							/>
						</div>
					{/if}

					<div
						class="rail-group"
						id="panel-courses"
						role={isMobile ? 'tabpanel' : undefined}
						aria-labelledby={isMobile ? 'tab-courses' : undefined}
						hidden={isMobile && activeTab !== 'courses'}
					>
						<CourseRail
							{courses}
							{lockedCrns}
							{enrolledCrns}
							{totalSections}
							{busy}
							{fetchState}
							{refreshState}
							{termCode}
							bind:courseName
							{courseNameError}
							onfetch={handleFetch}
							onrefresh={handleRefresh}
							ontermchange={setTerm}
							onremove={removeCourse}
							onpriority={saveCoursePriority}
							ontogglelock={toggleLock}
							onexclude={setSectionExcluded}
							onclearLocks={clearLocks}
							ontoggleenrolled={toggleEnrolled}
							onclearenrolled={clearEnrolled}
							onexcludeall={(id) => setAllSectionsExcluded(id, true)}
							onincludeall={(id) => setAllSectionsExcluded(id, false)}
						/>
					</div>

					<div
						class="rail-group"
						id="panel-options"
						role={isMobile ? 'tabpanel' : undefined}
						aria-labelledby={isMobile ? 'tab-options' : undefined}
						hidden={isMobile && activeTab !== 'options'}
					>
						<Preferences
							bind:earliestStartMin
							bind:minGapMinutes
							{daysOff}
							{excludedInstructors}
							bind:includeZeroSlot
							{termCode}
							ontoggleDay={toggleDayOff}
							onaddInstructor={addInstructor}
							onremoveInstructor={removeInstructor}
						/>

						{#if restrictedSections.length > 0 || fullSections.length > 0}
							<section class="mt-6 border-t border-rule pt-6">
								{#if restrictedSections.length > 0}
									<details>
										<summary class="cursor-pointer text-sm font-medium text-ink">
											Restricted sections
											<span class="text-xs text-ink-3">{restrictedSections.length}</span>
										</summary>
										<p class="meta mt-1">
											Auto-excluded by access rules. Include only if you qualify.
										</p>
										<ul class="mt-2 max-h-64 overflow-y-auto">
											{#each restrictedSections as entry (entry.section.crn)}
												<li class="flex items-start justify-between gap-3 border-b border-rule py-2">
													<div class="min-w-0">
														<p class="mono text-xs font-semibold">
															{entry.section.code}
															<span class="text-ink-3">Class Code {entry.section.crn}</span>
														</p>
														<p class="meta">
															{entry.courseName} · {entry.section.instructor || 'TBA'}
														</p>
														{#if entry.section.quotas && entry.section.quotas.length > 0}
															<ul class="mt-1 list-none space-y-1 p-0">
																{#each entry.section.quotas as quota, quotaIndex (quotaIndex)}
																	<li class="text-xs">
																		<span class="block text-ink-2"
																			>{quota.group || `Quota ${quotaIndex + 1}`} · {quota.slotsLeft}/{quota.capacity}
																			slots · demand {quota.demand}</span
																		>
																		{#if quota.restrictions}
																			<span class="block text-warn">{quota.restrictions}</span>
																		{/if}
																	</li>
																{/each}
															</ul>
														{:else}
															<p class="text-xs text-warn">{entry.section.restrictions}</p>
														{/if}
													</div>
													<button
														type="button"
														class={entry.section.excluded ? 'btn btn-secondary' : 'btn btn-danger'}
														onclick={() =>
															setSectionExcluded(
																entry.courseId,
																entry.section.crn,
																!entry.section.excluded
															)}
													>
														{entry.section.excluded ? 'Include' : 'Restrict'}
													</button>
												</li>
											{/each}
										</ul>
									</details>
								{/if}

								{#if fullSections.length > 0}
									<details class={restrictedSections.length > 0 ? 'mt-4 border-t border-rule pt-4' : ''}>
										<summary class="cursor-pointer text-sm font-medium text-ink">
											Full sections
											<span class="text-xs text-ink-3">{fullSections.length}</span>
										</summary>
										<p class="meta mt-1">
											0 slots left. Turn on “Include full sections” to schedule these.
										</p>
										<ul class="mt-2 max-h-64 overflow-y-auto">
											{#each fullSections as entry (entry.section.crn)}
												<li class="flex items-start justify-between gap-3 border-b border-rule py-2">
													<div class="min-w-0">
														<p class="mono text-xs font-semibold">
															{entry.section.code}
															<span class="text-ink-3">Class Code {entry.section.crn}</span>
														</p>
														<p class="meta">
															{entry.courseName} · {entry.section.instructor || 'TBA'}
														</p>
													</div>
													<span class="text-xs text-ink-3">
														{entry.section.slotsLeft}/{entry.section.capacity}
													</span>
												</li>
											{/each}
										</ul>
									</details>
								{/if}
							</section>
						{/if}
					</div>
				</div>

				<div class="rail-generate">
					<button
						type="button"
						class="btn btn-primary generate"
						disabled={!canGenerate}
						onclick={handleGenerate}
					>
						{isGenerating ? 'Generating…' : 'Generate schedules'}
					</button>
					<p class="meta generate-hint">Ranks up to 50 combinations by fit.</p>
				</div>
			</aside>

			<div class="canvas" hidden={isMobile && activeTab !== 'results'}>
				<div
					class="canvas-group"
					id="panel-results"
					role={isMobile ? 'tabpanel' : undefined}
					aria-labelledby={isMobile ? 'tab-results' : undefined}
					hidden={isMobile && activeTab !== 'results'}
				>
					{#if enrolledMissing.length > 0}
						<div class="canvas-notice">
							<Notice
								kind="danger"
								title="Enlisted class codes not found"
								detail={enrolledMissingDetail}
								ondismiss={() => (enrolledMissing = [])}
							/>
						</div>
					{/if}

					{#if conflictNotice}
						<div class="canvas-notice">
							<Notice
								kind="danger"
								title="Selected sections conflict"
								detail={conflictNotice}
								ondismiss={() => (conflictNotice = '')}
							/>
						</div>
					{/if}

					{#if hasGenerated && enrolledMissing.length === 0}
						<ResultsPanel
							{schedules}
							{courses}
							{options}
							{filter}
							{sort}
							{compareIds}
							{focusedId}
							{lockedCrns}
							{restoredAt}
							onfilter={(value) => (filter = value)}
							onsort={(value) => (sort = value)}
							onfocus={(id) => (focusedId = id)}
							oncompare={toggleCompare}
							onopencompare={openCompare}
							onlock={toggleLock}
							onentoggleenrolled={toggleEnrolled}
							onexclude={excludeFromResults}
							onregenerate={handleGenerate}
							onprint={handlePrint}
						/>
					{:else if enrolledMissing.length === 0}
						<div class="empty-state">
							<h2 class="empty-title">No schedules yet</h2>
							<p class="empty-body">
								Add a course, then generate. Combinations appear here, ranked by fit.
							</p>
							<button type="button" class="btn btn-secondary" onclick={focusCourseField}>
								Add a course
							</button>
						</div>
					{/if}
				</div>
			</div>
		</div>
	</main>

	<div class="app-actionbar" data-print="hide">
		{#if activeTab === 'results' && schedules.length > 0}
			<button
				type="button"
				class="btn btn-secondary"
				disabled={!canGenerate}
				onclick={handleGenerate}
			>
				{isGenerating ? 'Generating…' : 'Re-generate'}
			</button>
		{:else}
			<button
				type="button"
				class="btn btn-primary"
				disabled={!canGenerate}
				onclick={handleGenerate}
			>
				{isGenerating ? 'Generating…' : 'Generate schedules'}
			</button>
		{/if}
	</div>

	<footer class="app-footer" data-print="hide">
		<p>Runs entirely in your browser. Your data stays on this device.</p>
	</footer>
</div>

{#if undoState}
	<UndoBar
		message={undoState.message}
		actionLabel="Undo"
		onaction={undoLast}
		onDismiss={() => (undoState = null)}
	/>
{/if}

{#snippet instructionsFooter()}
	<button type="button" class="btn btn-secondary" onclick={() => (showInstructions = false)}>
		Close
	</button>
{/snippet}

<Dialog
	open={showInstructions}
	title="How it works"
	size="md"
	onclose={() => (showInstructions = false)}
	footer={instructionsFooter}
>
	<ol class="steps">
		<li>
			<span class="step-title">Add courses.</span>
			<span class="step-body">Type a course, then Fetch. Comma-separate for a batch.</span>
		</li>
		<li>
			<span class="step-title">Set constraints.</span>
			<span class="step-body">Priorities rank courses; hard filters remove sections.</span>
		</li>
		<li>
			<span class="step-title">Generate and compare.</span>
			<span class="step-body">Rank up to 50 combinations, then compare any three.</span>
		</li>
	</ol>
</Dialog>

{#if showCompare && compareSchedules.length >= 2}
	<ScheduleCompare
		schedules={compareSchedules}
		{courses}
		{enrolledCrns}
		onclose={() => (showCompare = false)}
	/>
{/if}

{#if showDiff}
	<RefreshDiff
		added={diffData.added}
		removed={diffData.removed}
		changed={diffData.changed}
		{enrolledCrns}
		onclose={() => (showDiff = false)}
	/>
{/if}

<style>
	.app-shell {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		overflow: hidden;
	}

	.app-header {
		position: sticky;
		top: 0;
		z-index: var(--z-header);
		flex: none;
		height: var(--header-h);
		border-bottom: 1px solid var(--color-rule);
		background-color: var(--color-canvas);
	}

	.header-inner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		width: 100%;
		max-width: 1720px;
		height: 100%;
		margin: 0 auto;
		padding: 0 var(--gutter-md);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.brand-mark {
		flex: none;
		width: 8px;
		height: 8px;
		background-color: var(--color-maroon);
	}

	.brand-title {
		margin: 0;
		font-size: var(--text-md);
		line-height: var(--text-md--line-height);
		font-weight: 600;
		letter-spacing: var(--tracking-snug);
		white-space: nowrap;
	}

	.app-main {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		min-height: 0;
		width: 100%;
		overflow: hidden;
	}

	.workbench {
		display: grid;
		flex: 1 1 auto;
		grid-template-columns: var(--rail-w) minmax(0, 1fr);
		align-items: stretch;
		width: 100%;
		max-width: 1720px;
		min-height: 0;
		margin: 0 auto;
		overflow: hidden;
	}

	.app-rail {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		border-right: 1px solid var(--color-rule);
	}

	.rail-scroll {
		flex: 1 1 auto;
		min-height: 0;
		/* Clear the pinned generate bar (button + helper + padding + rule). */
		padding: 20px var(--gutter-md)
			calc(12px + var(--control-h) + 8px + var(--text-xs--line-height) + 12px + 17px);
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.app-rail[hidden],
	.canvas[hidden],
	.rail-group[hidden],
	.canvas-group[hidden] {
		display: none;
	}

	@media (min-width: 1024px) {
		.rail-group + .rail-group {
			margin-top: 24px;
			padding-top: 24px;
			border-top: 1px solid var(--color-rule);
		}
	}

	.rail-notice {
		margin-bottom: 16px;
	}

	.rail-generate {
		flex: none;
		padding: 12px var(--gutter-md);
		border-top: 1px solid var(--color-rule);
		background-color: var(--color-canvas);
	}

	.generate {
		width: 100%;
	}

	.generate-hint {
		margin: 8px 0 0;
		text-align: center;
	}

	.canvas {
		min-width: 0;
		height: 100%;
		min-height: 0;
		padding: 0 var(--gutter-md);
		overflow: auto;
		overscroll-behavior: contain;
	}

	.canvas-notice {
		padding-top: 12px;
	}

	.page-notice {
		flex: none;
		max-width: 1720px;
		margin: 0 auto;
		padding: 12px var(--gutter-md) 0;
	}

	.empty-state {
		max-width: 56ch;
		padding: 48px 0;
		border-top: 1px solid var(--color-rule);
	}

	.empty-title {
		margin: 0;
		font-size: var(--text-base);
		line-height: var(--text-base--line-height);
		font-weight: 600;
	}

	.empty-body {
		margin: 4px 0 0;
		color: var(--color-ink-2);
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
	}

	.empty-state .btn {
		margin-top: 12px;
	}

	.app-actionbar {
		position: fixed;
		right: 0;
		bottom: 0;
		left: 0;
		z-index: var(--z-sticky);
		display: none;
		padding: 6px var(--gutter) calc(6px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--color-rule);
		background-color: var(--color-canvas);
	}

	.app-actionbar .btn {
		width: 100%;
	}

	.app-footer {
		flex: none;
		border-top: 1px solid var(--color-rule);
	}

	.app-footer p {
		max-width: 1720px;
		margin: 0 auto;
		padding: 24px var(--gutter-md);
		color: var(--color-ink-3);
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
	}

	.steps {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin: 0;
		padding-left: 20px;
		color: var(--color-ink-2);
		font-size: var(--text-base);
		line-height: var(--text-base--line-height);
	}

	.step-title {
		display: block;
		color: var(--color-ink);
		font-weight: 600;
	}

	.step-body {
		display: block;
	}

	@media (min-width: 1280px) {
		.workbench {
			grid-template-columns: var(--rail-w-xl) minmax(0, 1fr);
		}

		.header-inner,
		.rail-scroll,
		.canvas,
		.page-notice {
			padding-right: var(--gutter-lg);
			padding-left: var(--gutter-lg);
		}

		.rail-generate {
			padding-right: var(--gutter-lg);
			padding-left: var(--gutter-lg);
		}

		.app-footer p {
			padding-right: var(--gutter-lg);
			padding-left: var(--gutter-lg);
		}
	}

	@media (max-width: 1023.98px) {
		.app-header {
			height: var(--header-h-mobile);
		}

		.header-inner {
			padding: 0 var(--gutter);
		}

		.app-tabs {
			position: sticky;
			top: var(--header-h-mobile);
			z-index: var(--z-header);
			flex: none;
			height: var(--tabbar-h);
			border-bottom: 1px solid var(--color-rule);
			background-color: var(--color-canvas);
		}

		.tabs {
			display: flex;
			height: 100%;
		}

		.tab {
			display: inline-flex;
			align-items: center;
			gap: 6px;
			min-height: var(--tabbar-h);
			padding: 0 16px;
			border: 0;
			border-bottom: 2px solid transparent;
			background-color: transparent;
			color: var(--color-ink-2);
			font-family: var(--font-sans);
			font-size: var(--text-xs);
			line-height: var(--text-xs--line-height);
			font-weight: 500;
			cursor: pointer;
		}

		.tab[aria-selected='true'] {
			border-bottom-color: var(--color-ink);
			color: var(--color-ink);
		}

		.tab-count {
			font-size: var(--text-2xs);
			line-height: var(--text-2xs--line-height);
			font-weight: 500;
			color: var(--color-ink-3);
		}

		.workbench {
			display: block;
			height: 100%;
			min-height: 0;
		}

		.app-rail {
			height: 100%;
			min-height: 0;
			border-right: 0;
		}

		.rail-scroll {
			padding: 0;
			overflow-y: auto;
			overscroll-behavior: contain;
		}

		.rail-group {
			padding: 16px;
		}

		.rail-notice {
			margin: 0;
			padding: 16px 16px 0;
		}

		.rail-generate {
			display: none;
		}

		.canvas {
			height: 100%;
			padding: 0 var(--gutter) 8px;
		}

		.page-notice {
			padding: 8px var(--gutter) 0;
		}

		.app-main {
			min-height: 0;
		}

		.app-actionbar {
			position: static;
			display: block;
		}

		.app-footer {
			display: none;
		}
	}

	@media (min-width: 640px) and (max-width: 1023.98px) {
		.workbench,
		.header-inner,
		.app-tabs .tabs,
		.app-footer p {
			max-width: 720px;
			margin-right: auto;
			margin-left: auto;
		}

		.header-inner {
			padding: 0 var(--gutter-md);
		}

		.rail-group {
			padding: 24px;
		}

		.rail-notice {
			margin: 0;
			padding: 24px 24px 0;
		}

		.canvas {
			padding: 0 var(--gutter-md) 8px;
		}
	}

	@media print {
		.app-shell {
			height: auto;
			overflow: visible;
		}

		.app-main {
			display: block;
			overflow: visible;
		}

		.workbench,
		.app-rail,
		.canvas {
			height: auto;
			min-height: 0;
			overflow: visible;
		}
	}
</style>
