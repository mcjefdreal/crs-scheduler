<script module lang="ts">
	import { freeDays, latestEndMin } from '$lib/format';
	import type { Course, Schedule, SortKey } from '$lib/types';

	/** CRN → owning course, used for labels, filter matching, and priorities. */
	export function indexCourses(courses: Course[]): Record<number, Course> {
		const byCrn: Record<number, Course> = {};
		for (const course of courses) {
			for (const section of course.sections) byCrn[section.crn] = course;
		}
		return byCrn;
	}

	/**
	 * Result order shown by the panel: filter first (course name, section code,
	 * instructor, CRN), then sort. Tie-break is fit score, then chance, then the
	 * stable schedule id, so ranked rows never reshuffle on unrelated renders.
	 */
	export function arrangeSchedules(
		schedules: Schedule[],
		courses: Course[],
		filter: string,
		sort: SortKey
	): Schedule[] {
		const courseByCrn = indexCourses(courses);
		const needle = filter.trim().toLowerCase();
		const matched = needle
			? schedules.filter((schedule) =>
					schedule.sections.some((section) => {
						const courseName = courseByCrn[section.crn]?.name ?? '';
						return (
							courseName.toLowerCase().includes(needle) ||
							section.code.toLowerCase().includes(needle) ||
							section.instructor.toLowerCase().includes(needle) ||
							String(section.crn).includes(needle)
						);
					})
				)
			: [...schedules];

		const primary = (a: Schedule, b: Schedule): number => {
			switch (sort) {
				case 'chance':
					return b.probability - a.probability;
				case 'earliest':
					return (latestEndMin(a.sections) ?? Infinity) - (latestEndMin(b.sections) ?? Infinity);
				case 'freeDays':
					return freeDays(b.sections) - freeDays(a.sections);
				default:
					return b.score - a.score;
			}
		};

		return matched.sort((a, b) => {
			const first = primary(a, b);
			if (first !== 0) return first;
			if (b.score !== a.score) return b.score - a.score;
			if (b.probability !== a.probability) return b.probability - a.probability;
			return a.id.localeCompare(b.id);
		});
	}
</script>

<script lang="ts">
	import AgendaList from './AgendaList.svelte';
	import ComboRow from './ComboRow.svelte';
	import Dialog from './Dialog.svelte';
	import Icon from './Icon.svelte';
	import LockButton from './LockButton.svelte';
	import TimelineGrid, { computeBounds } from './TimelineGrid.svelte';
	import { onMount } from 'svelte';
	import { diagnoseNoSchedules, explainSchedule, type ScheduleExplanation } from '$lib/explain';
	import { formatMeetingDays, formatTime, formatTimeRange } from '$lib/format';
	import type { ScheduleOptions } from '$lib/scheduler';
	import type { Section } from '$lib/types';

	interface Props {
		schedules: Schedule[];
		courses: Course[];
		options: ScheduleOptions;
		filter: string;
		sort: SortKey;
		compareIds: string[];
		focusedId: string | null;
		lockedCrns: number[];
		restoredAt?: number | null;
		onfilter: (value: string) => void;
		onsort: (value: SortKey) => void;
		onfocus: (id: string) => void;
		oncompare: (id: string) => void;
		onopencompare: () => void;
		onlock: (crn: number) => void;
		onexclude: (section: Section) => void;
		onregenerate: () => void;
		onprint?: () => void;
		onentoggleenrolled?: (crn: number) => void;
	}

	let {
		schedules,
		courses,
		options,
		filter,
		sort,
		compareIds,
		focusedId,
		lockedCrns,
		restoredAt = null,
		onfilter,
		onsort,
		onfocus,
		oncompare,
		onopencompare,
		onlock,
		onexclude,
		onregenerate,
		onprint,
		onentoggleenrolled
	}: Props = $props();

	const uid = $props.id();
	const filterId = `${uid}-filter`;
	const sortId = `${uid}-sort`;
	const compareHintId = `${uid}-compare-hint`;
	const rankingId = `${uid}-ranking`;
	const titleId = `${uid}-title`;

	const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
	const SORT_OPTIONS: ReadonlyArray<{ value: SortKey; label: string }> = [
		{ value: 'fit', label: 'Best fit' },
		{ value: 'chance', label: 'Highest chance' },
		{ value: 'earliest', label: 'Earliest finish' },
		{ value: 'freeDays', label: 'Most free days' }
	];
	const SORT_LINE: Record<SortKey, string> = {
		fit: 'fit',
		chance: 'highest chance',
		earliest: 'earliest finish',
		freeDays: 'most free days'
	};
	const COMPARE_CAP = 3;

	let innerWidth = $state(1280);
	let sheetOpen = $state(false);
	let sheetView = $state<'agenda' | 'grid'>('grid');
	let showRanking = $state(false);
	let selectedCrn = $state<number | null>(null);
	let listEl = $state<HTMLElement | null>(null);

	const isWide = $derived(innerWidth >= 1024);
	const showSheet = $derived(sheetOpen && !isWide);

	const courseByCrn = $derived(indexCourses(courses));

	const enrolledSet = $derived(new Set(options.enrolledCrns ?? []));

	const search = $derived(filter.trim().toLowerCase());

	const visible = $derived(arrangeSchedules(schedules, courses, filter, sort));

	const focused = $derived(visible.find((schedule) => schedule.id === focusedId) ?? visible[0] ?? null);
	const focusedRank = $derived(
		focused ? visible.findIndex((schedule) => schedule.id === focused.id) + 1 : 0
	);
	const explanation = $derived(focused ? explainSchedule(focused, courses, options) : null);
	const bounds = $derived(
		computeBounds(
			schedules.flatMap((schedule) =>
				schedule.sections.flatMap((section) => section.meetings)
			)
		)
	);
	const diagnosis = $derived(diagnoseNoSchedules(courses, options));
	const restoredLabel = $derived(restoredAt ? clockLabel(restoredAt) : null);

	const diagnosisLines = $derived.by(() => {
		const lines: string[] = [];
		for (const course of diagnosis.emptyCourses) {
			lines.push(`${course.name} has no eligible sections after your filters.`);
		}
		if (diagnosis.lockedConflictCrns) {
			const [first, second] = diagnosis.lockedConflictCrns;
			lines.push(`Locked class codes ${first} and ${second} conflict. Unlock one to generate.`);
		}
		if (diagnosis.courseConflict) {
			const conflict = diagnosis.courseConflict;
			if (conflict.reason === 'gap') {
				const gap = options.minGapMinutes ?? 0;
				lines.push(
					`Every ${conflict.courseA} section conflicts with ${conflict.courseB} at the ${gap}-minute gap.`
				);
			} else {
				lines.push(
					`Every ${conflict.courseA} section overlaps a ${conflict.courseB} section.`
				);
			}
		}
		if (lines.length === 0) {
			lines.push(
				'Every combination is blocked by the hard filters. Loosen the minimum gap or include full sections.'
			);
		}
		return lines;
	});

	onMount(() => {
		if (focused && focused.id !== focusedId) onfocus(focused.id);
	});

	function handleFilter(value: string) {
		const next = arrangeSchedules(schedules, courses, value, sort);
		const currentId = focused?.id;
		if (next.length > 0 && (!currentId || !next.some((schedule) => schedule.id === currentId))) {
			onfocus(next[0].id);
		}
		onfilter(value);
	}

	function attachList(node: HTMLElement) {
		listEl = node;
		return () => {
			listEl = null;
		};
	}

	function clockLabel(ms: number): string {
		return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
	}

	function chanceLabel(schedule: Schedule): string {
		return `${(schedule.probability * 100).toFixed(1)}%`;
	}

	function courseNameFor(section: Section): string {
		return courseByCrn[section.crn]?.name ?? section.code.trim().split(/\s+/).slice(0, 2).join(' ');
	}

	function sectionNameFor(section: Section): string {
		const courseName = courseByCrn[section.crn]?.name;
		if (courseName && section.code.toLowerCase().startsWith(courseName.toLowerCase())) {
			const rest = section.code.slice(courseName.length).trim();
			if (rest) return rest;
		}
		const parts = section.code.trim().split(/\s+/);
		return parts.length > 2 ? parts.slice(2).join(' ') : section.code;
	}

	function meetingSummary(section: Section): string {
		if (section.meetings.length === 0) return 'TBA';
		return section.meetings
			.map(
				(meeting) =>
					`${formatMeetingDays(meeting.days)} ${formatTimeRange(meeting.startMin, meeting.endMin)}`
			)
			.join(', ');
	}

	function roomSummary(section: Section): string {
		const rooms: string[] = [];
		for (const meeting of section.meetings) {
			const room = meeting.room.trim();
			if (room && !rooms.includes(room)) rooms.push(room);
		}
		return rooms.length > 0 ? rooms.join(', ') : 'TBA';
	}

	function restrictionText(section: Section): string {
		return section.restrictions.trim() || (section.excluded ? 'Restricted section' : '');
	}

	function priorityNote(schedule: Schedule, breakdown: ScheduleExplanation): string {
		const notes: string[] = [];
		for (const section of schedule.sections) {
			if (enrolledSet.has(section.crn)) continue;
			const course = courseByCrn[section.crn];
			if (!course || !course.priority) continue;
			const note = `${course.name} is P${course.priority}`;
			if (!notes.includes(note)) notes.push(note);
		}
		if (notes.length === 0) {
			return breakdown.enrolledCount > 0
				? 'No priorities on remaining courses. Already-enlisted priority is excluded.'
				: 'No course priorities set.';
		}
		const base = notes.join(' · ');
		return breakdown.enrolledCount > 0
			? `${base}. Already-enlisted priority is excluded.`
			: base;
	}

	function availabilityValue(breakdown: ScheduleExplanation): string {
		const factors = breakdown.perSection.map((entry) => entry.chance.toFixed(2));
		return `${factors.length > 0 ? factors.join(' × ') : '1.00'} = ${breakdown.sectionChance.toFixed(3)}`;
	}

	function availabilityNote(breakdown: ScheduleExplanation): string {
		const base = "Chance estimate from each section's slots left and demand.";
		return breakdown.enrolledCount > 0
			? `${base} Already-enlisted sections count as 1.00.`
			: base;
	}

	function earlyNote(breakdown: ScheduleExplanation): string {
		if (options.earliestStartMin === undefined) return 'No start-time preference set.';
		const count = breakdown.earlySections;
		const base = `${count} section${count === 1 ? '' : 's'} start${
			count === 1 ? 's' : ''
		} before ${formatTime(options.earliestStartMin)}`;
		return breakdown.enrolledCount > 0 ? `${base}. Already-enlisted sections are skipped.` : base;
	}

	function dayOffNote(breakdown: ScheduleExplanation): string {
		if (breakdown.remainingCount === 0) return 'Not applied: all courses already enlisted.';
		const days = options.daysOff ?? [];
		if (days.length === 0) return 'No days off selected.';
		const names = days.map((day) => DAY_NAMES[day]).filter((name) => name !== undefined);
		const count = breakdown.offDayHits;
		const base = `${count} class${count === 1 ? '' : 'es'} on ${names.join(', ')}`;
		return breakdown.enrolledCount > 0 ? `${base}. Includes already-enlisted classes.` : base;
	}

	function scopeLabel(breakdown: ScheduleExplanation): string {
		const count = breakdown.remainingCount;
		if (count === 0) return 'all courses already enlisted';
		return `over ${count} remaining course${count === 1 ? '' : 's'}`;
	}

	function selectSchedule(id: string) {
		onfocus(id);
		selectedCrn = null;
		if (!isWide) {
			sheetView = 'grid';
			sheetOpen = true;
		}
	}

	function toggleCompare(id: string) {
		if (compareIds.includes(id)) oncompare(id);
		else if (compareIds.length < COMPARE_CAP) oncompare(id);
	}

	function compareDisabled(id: string): boolean {
		return !compareIds.includes(id) && compareIds.length >= COMPARE_CAP;
	}

	function focusRow(index: number) {
		const rows = listEl?.querySelectorAll<HTMLButtonElement>('button.row');
		rows?.[index]?.focus();
	}

	function handleRowKeydown(event: KeyboardEvent, index: number) {
		const last = visible.length - 1;
		if (
			(event.key === 'c' || event.key === 'C') &&
			!event.metaKey &&
			!event.ctrlKey &&
			!event.altKey
		) {
			event.preventDefault();
			toggleCompare(visible[index].id);
			return;
		}
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			selectSchedule(visible[index].id);
			return;
		}

		let next = index;
		switch (event.key) {
			case 'ArrowDown':
			case 'ArrowRight':
				next = Math.min(index + 1, last);
				break;
			case 'ArrowUp':
			case 'ArrowLeft':
				next = Math.max(index - 1, 0);
				break;
			case 'Home':
				next = 0;
				break;
			case 'End':
				next = last;
				break;
			default:
				return;
		}

		event.preventDefault();
		if (next !== index) {
			onfocus(visible[next].id);
			focusRow(next);
		}
	}

	function closeSheet() {
		sheetOpen = false;
	}
</script>

<svelte:window bind:innerWidth />

{#snippet compareCheck(schedule: Schedule, rank: number)}
	<label class="compare-check">
		<input
			type="checkbox"
			checked={compareIds.includes(schedule.id)}
			disabled={compareDisabled(schedule.id)}
			onchange={() => toggleCompare(schedule.id)}
		/>
		<span>Compare</span>
		<span class="sr-only"> schedule #{rank}</span>
	</label>
{/snippet}

{#snippet rankingDetail(
	schedule: Schedule,
	breakdown: ScheduleExplanation,
	open: boolean
)}
	<section class="ranking" id={rankingId} hidden={!open}>
		<h4 class="section-title">Ranking detail</h4>
		<dl class="ranking-list">
			<div class="ranking-row">
				<dt>Section availability</dt>
				<dd class="ranking-value">{availabilityValue(breakdown)}</dd>
				<dd class="ranking-note">{availabilityNote(breakdown)}</dd>
			</div>
			<div class="ranking-row">
				<dt>Priority</dt>
				<dd class="ranking-value">×{breakdown.priorityMultiplier.toFixed(2)}</dd>
				<dd class="ranking-note">{priorityNote(schedule, breakdown)}</dd>
			</div>
			<div class="ranking-row">
				<dt>Early classes</dt>
				<dd class="ranking-value">×{breakdown.earlyMultiplier.toFixed(2)}</dd>
				<dd class="ranking-note">{earlyNote(breakdown)}</dd>
			</div>
			<div class="ranking-row">
				<dt>Day off</dt>
				<dd class="ranking-value">×{breakdown.dayOffMultiplier.toFixed(2)}</dd>
				<dd class="ranking-note">{dayOffNote(breakdown)}</dd>
			</div>
			<div class="ranking-row">
				<dt>Fit score</dt>
				<dd class="ranking-value">{breakdown.fitScore.toFixed(3)}</dd>
				<dd class="ranking-note">Higher is better. Combinations are ranked by this score.</dd>
			</div>
		</dl>
	</section>
{/snippet}

{#snippet sectionsTable(schedule: Schedule, rank: number)}
	<section class="sections-section">
		<h4 class="section-title">Sections</h4>
		<div class="table-wrap">
			<table class="sections">
				<caption class="sr-only">Sections in schedule #{rank}</caption>
				<thead>
					<tr>
						<th scope="col" class="course-cell">Course</th>
						<th scope="col">Section</th>
						<th scope="col" class="num">Class Code</th>
						<th scope="col">Instructor</th>
						<th scope="col">Time</th>
						<th scope="col">Room</th>
						<th scope="col" class="num">Slots</th>
						<th scope="col" class="num">Demand</th>
						<th scope="col" class="actions-cell no-print">
							<span class="sr-only">Section actions</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{#each schedule.sections as section (section.crn)}
						{@const enrolled = enrolledSet.has(section.crn)}
						<tr
							class="section-row"
							data-selected={selectedCrn === section.crn}
							data-enrolled={enrolled ? 'true' : undefined}
						>
							<th scope="row" class="course-cell">{courseNameFor(section)}</th>
							<td>
								<span class="section-cell">
									<span class="section-name">{sectionNameFor(section)}</span>
									{#if enrolled}
										<span class="tag enrolled-tag">Enlisted</span>
									{/if}
								</span>
							</td>
							<td class="num crn">{section.crn}</td>
							<td>{section.instructor || 'TBA'}</td>
							<td>{meetingSummary(section)}</td>
							<td>{roomSummary(section)}</td>
							<td class="num"
								>{#if section.quotas && section.quotas.length > 0}—{:else}{section
										.slotsLeft}/{section.capacity}{/if}</td
							>
							<td class="num"
								>{#if section.quotas && section.quotas.length > 0}—{:else}{section.demand}{/if}</td
							>
							<td class="actions-cell no-print">
								<div class="row-actions">
									{#if enrolled}
										<button
											type="button"
											class="btn btn-quiet row-action row-unenroll"
											aria-label={`Unmark class code ${section.crn} as already enlisted`}
											title="Unmark as enlisted"
											onclick={() => onentoggleenrolled?.(section.crn)}
										>
											<Icon name="close" size={16} />
											<span>Unenlist</span>
										</button>
									{:else}
										<LockButton
											locked={lockedCrns.includes(section.crn)}
											label={`${lockedCrns.includes(section.crn) ? 'Unlock' : 'Lock'} class code ${section.crn}`}
											ontoggle={() => onlock(section.crn)}
											size="sm"
										/>
										<button
											type="button"
											class="btn btn-danger row-exclude"
											onclick={() => onexclude(section)}
										>
											Exclude
										</button>
										<button
											type="button"
											class="btn btn-quiet row-action row-enroll"
											aria-label={`Mark class code ${section.crn} as already enlisted`}
											title="Mark as enlisted"
											onclick={() => onentoggleenrolled?.(section.crn)}
										>
											<Icon name="check" size={16} />
										</button>
									{/if}
								</div>
							</td>
						</tr>
						{#if section.quotas && section.quotas.length > 0}
							{#each section.quotas as quota, quotaIndex (quotaIndex)}
								<tr class="restriction-row">
									<td colspan="6">
										<span class="quota-group">{quota.group || `Quota ${quotaIndex + 1}`}</span>
										{#if quota.restrictions}
											<span class="quota-restriction">{quota.restrictions}</span>
										{/if}
									</td>
									<td class="num">{quota.slotsLeft}/{quota.capacity}</td>
									<td class="num">{quota.demand}</td>
									<td class="no-print"></td>
								</tr>
							{/each}
						{:else if restrictionText(section)}
							<tr class="restriction-row">
								<td colspan="9">
									<span class="restriction-text">Restricted · {restrictionText(section)}</span>
								</td>
							</tr>
						{/if}
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{/snippet}

{#snippet sheetFooter()}
	<button type="button" class="btn btn-secondary" onclick={closeSheet}>Close</button>
{/snippet}

<section class="results print" aria-labelledby={titleId}>
	<h2 id={titleId} class="sr-only">Results</h2>

	{#if schedules.length > 0}
		<div class="toolbar app-toolbar" data-print="hide">
			<div class="summary">
			<p class="count">
				{schedules.length} combination{schedules.length === 1 ? '' : 's'}
			</p>
			<p class="meta">
				Sorted by {SORT_LINE[sort]}{enrolledSet.size > 0
					? ` · ${enrolledSet.size} already enlisted`
					: ''}{search ? ` · ${visible.length} shown` : ''}
			</p>
			{#if schedules.length === 50}
				<p class="meta cap">
					Showing the top 50 by fit. Narrow the constraints to see different combinations.
				</p>
			{/if}
			{#if restoredLabel}
				<p class="restored">
					Restored from {restoredLabel}.
					<button type="button" class="inline-action" onclick={onregenerate}>Re-generate</button>
				</p>
			{/if}
		</div>

		<div class="controls">
			<div class="field">
				<label class="label" for={filterId}>Filter</label>
				<input
					id={filterId}
					class="input filter"
					type="search"
					placeholder="Course, class code, or instructor"
					value={filter}
					oninput={(event) => handleFilter(event.currentTarget.value)}
				/>
			</div>
			<div class="field">
				<label class="label" for={sortId}>Sort</label>
				<select
					id={sortId}
					class="select sort"
					value={sort}
					onchange={(event) => onsort(event.currentTarget.value as SortKey)}
				>
					{#each SORT_OPTIONS as option (option.value)}
						<option value={option.value}>{option.label}</option>
					{/each}
				</select>
			</div>
			<div class="compare">
				<button
					type="button"
					class="btn btn-secondary"
					disabled={compareIds.length < 2}
					aria-describedby={compareIds.length > 0 ? compareHintId : undefined}
					onclick={onopencompare}
				>
					Compare {compareIds.length}
				</button>
				{#if compareIds.length > 0}
					<span class="meta" id={compareHintId}>Select up to 3</span>
				{/if}
			</div>
		</div>
		</div>
	{/if}

	{#if schedules.length > 0 && visible.length > 0}
		<div class="body">
			<div class="index app-index" data-print="hide" {@attach attachList}>
				<ol class="index-list" aria-label="Combination index">
					{#each visible as schedule, index (schedule.id)}
						<ComboRow
							{schedule}
							rank={index + 1}
							selected={focused?.id === schedule.id}
							checked={compareIds.includes(schedule.id)}
							checkDisabled={compareDisabled(schedule.id)}
							onselect={() => selectSchedule(schedule.id)}
							oncheck={() => toggleCompare(schedule.id)}
							onkeydown={(event) => handleRowKeydown(event, index)}
						/>
					{/each}
				</ol>
			</div>

			{#if isWide && focused && explanation}
				<div class="preview">
					{#key focused.id}
						<div class="preview-content">
							<p class="print-only print-head">
								CRS Scheduler{restoredLabel ? ` · restored ${restoredLabel}` : ''}
							</p>

							<div class="preview-head" data-print="hide">
								<h3 class="preview-rank"><span class="sr-only">Schedule </span>#{focusedRank}</h3>
								<p class="preview-chance">
									<span class="label">Chance estimate</span>
									<span class="preview-chance-value">{chanceLabel(focused)}</span>
									<span class="chance-scope">{scopeLabel(explanation)}</span>
								</p>
								<button
									type="button"
									class="btn btn-quiet detail-toggle"
									aria-expanded={showRanking}
									aria-controls={rankingId}
									onclick={() => (showRanking = !showRanking)}
								>
									Ranking detail
									<span class="chevron" data-open={showRanking} aria-hidden="true">
										<Icon name="chevron" size={16} />
									</span>
								</button>
								{@render compareCheck(focused, focusedRank)}
								{#if onprint}
									<button type="button" class="btn btn-secondary print-btn" onclick={onprint}>
										<Icon name="print" size={16} />
										<span class="print-label">Print</span>
									</button>
								{/if}
							</div>

							<div class="grid-wrap">
								<TimelineGrid
									sections={focused.sections}
									startMin={bounds.start}
									endMin={bounds.end}
									{selectedCrn}
									onselect={(section) => (selectedCrn = section.crn)}
									label={`Schedule #${focusedRank} timetable`}
								/>
							</div>

							{@render rankingDetail(focused, explanation, showRanking)}
							{@render sectionsTable(focused, focusedRank)}
						</div>
					{/key}
				</div>
			{/if}
		</div>
	{:else if schedules.length > 0}
		<div class="state" data-print="hide">
			<p class="state-title">No combinations match the filter.</p>
			<p class="state-body">
				Nothing matches “{filter.trim()}”. Clear the filter to see all {schedules.length}
				combinations.
			</p>
			<button type="button" class="btn btn-secondary" onclick={() => handleFilter('')}>
				Clear filter
			</button>
		</div>
	{:else if courses.length === 0}
		<div class="state" data-print="hide">
			<p class="state-title">No schedules yet</p>
			<p class="state-body">
				Add a course, then generate. Combinations appear here, ranked by fit.
			</p>
		</div>
	{:else}
		<div class="state" data-print="hide">
			<p class="state-title">No combination fits these constraints.</p>
			<ul class="state-list">
				{#each diagnosisLines as line, index (index)}
					<li>{line}</li>
				{/each}
			</ul>
		</div>
	{/if}

	{#if showSheet && focused && explanation}
		<Dialog
			open={true}
			title={`Schedule #${focusedRank}`}
			size="xl"
			onclose={closeSheet}
			footer={sheetFooter}
		>
			<div class="sheet">
				<div class="sheet-head" data-print="hide">
					<p class="sheet-rank">#{focusedRank}</p>
					<p class="preview-chance">
						<span class="label">Chance estimate</span>
						<span class="preview-chance-value">{chanceLabel(focused)}</span>
						<span class="chance-scope">{scopeLabel(explanation)}</span>
					</p>
					<button
						type="button"
						class="btn btn-quiet detail-toggle"
						aria-expanded={showRanking}
						aria-controls={rankingId}
						onclick={() => (showRanking = !showRanking)}
					>
						Ranking detail
						<span class="chevron" data-open={showRanking} aria-hidden="true">
							<Icon name="chevron" size={16} />
						</span>
					</button>
					{@render compareCheck(focused, focusedRank)}
					{#if onprint}
						<button type="button" class="btn btn-secondary print-btn" onclick={onprint}>
							<Icon name="print" size={16} />
							<span class="print-label">Print</span>
						</button>
					{/if}
				</div>

				<div class="view-toggle" role="group" aria-label="Timetable view" data-print="hide">
					<button
						type="button"
						class="btn view-btn"
						aria-pressed={sheetView === 'grid'}
						onclick={() => (sheetView = 'grid')}
					>
						Grid
					</button>
					<button
						type="button"
						class="btn view-btn"
						aria-pressed={sheetView === 'agenda'}
						onclick={() => (sheetView = 'agenda')}
					>
						Agenda
					</button>
				</div>

				{#if sheetView === 'agenda'}
					<AgendaList
						sections={focused.sections}
						{selectedCrn}
						onselect={(section) => (selectedCrn = section.crn)}
					/>
				{:else}
					<div class="grid-wrap">
						<TimelineGrid
							sections={focused.sections}
							startMin={bounds.start}
							endMin={bounds.end}
							{selectedCrn}
							onselect={(section) => (selectedCrn = section.crn)}
							label={`Schedule #${focusedRank} timetable`}
						/>
					</div>
				{/if}

				{@render rankingDetail(focused, explanation, showRanking)}
				{@render sectionsTable(focused, focusedRank)}
			</div>
		</Dialog>
	{/if}
</section>

<style>
	.results {
		min-width: 0;
	}

	.toolbar {
		position: sticky;
		top: 0;
		z-index: var(--z-sticky);
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px 24px;
		padding: 12px 0;
		border-bottom: 1px solid var(--color-rule);
		background-color: var(--color-canvas);
	}

	.summary {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.count {
		margin: 0;
		font-size: 20px;
		line-height: 28px;
		font-weight: 600;
		letter-spacing: var(--tracking-snug);
	}

	.summary .meta {
		margin: 0;
	}

	.cap {
		max-width: 56ch;
	}

	.restored {
		margin: 0;
		color: var(--color-ink-3);
		font-family: var(--font-sans);
		font-size: var(--text-2xs);
		line-height: var(--text-2xs--line-height);
		font-weight: 500;
	}

	.inline-action {
		padding: 0;
		border: 0;
		background-color: transparent;
		color: var(--color-ink-2);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}

	.inline-action:hover {
		color: var(--color-ink);
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 12px 16px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.filter {
		width: 244px;
	}

	.sort {
		width: 160px;
	}

	.compare {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
	}

	.compare .meta {
		margin: 0;
	}

	.body {
		display: block;
	}

	.index {
		border-bottom: 1px solid var(--color-rule);
	}

	.index-list {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.preview {
		min-width: 0;
	}

	.preview-content {
		animation: preview-in 120ms var(--ease-out);
	}

	@keyframes preview-in {
		from {
			opacity: 0.4;
		}
		to {
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.preview-content {
			animation: none;
		}

		.chevron {
			transition: none;
		}
	}

	.print-head {
		margin: 0;
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 16px;
	}

	.preview-head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 16px;
		padding: 12px 0;
		border-bottom: 1px solid var(--color-rule);
	}

	.preview-rank {
		margin: 0;
		font-size: 24px;
		line-height: 28px;
		font-weight: 500;
	}

	.preview-chance {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 6px;
		margin: 0;
	}

	.preview-chance-value {
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
	}

	.chance-scope {
		color: var(--color-ink-3);
		font-size: 12px;
		line-height: 16px;
	}

	.detail-toggle {
		min-height: 32px;
		padding: 0 8px;
	}

	.chevron {
		display: inline-flex;
		transition: transform 90ms var(--ease-out);
	}

	.chevron[data-open='true'] {
		transform: rotate(90deg);
	}

	.compare-check {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 32px;
		color: var(--color-ink-2);
		font-size: 12px;
		line-height: 16px;
		cursor: pointer;
	}

	.compare-check input {
		width: 16px;
		height: 16px;
		margin: 0;
		border: 1.5px solid var(--color-control-border);
		border-radius: var(--radius-xs);
		background-color: var(--color-surface);
		appearance: none;
		cursor: pointer;
	}

	.compare-check input:checked {
		border-color: var(--color-maroon);
		background-color: var(--color-maroon);
	}

	.compare-check input:checked::before {
		content: '';
		display: block;
		width: 8px;
		height: 4px;
		margin: 3px auto 0;
		border-bottom: 1.5px solid var(--color-surface);
		border-left: 1.5px solid var(--color-surface);
		transform: rotate(-45deg);
	}

	.compare-check input:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	.compare-check input:disabled {
		border-color: var(--color-rule-strong);
		background-color: var(--color-surface-2);
		cursor: not-allowed;
	}

	.print-btn {
		margin-left: auto;
	}

	@media (max-width: 767.98px) {
		.print-btn {
			width: 44px;
			min-width: 44px;
			padding: 0;
		}

		.print-btn .print-label {
			display: none;
		}
	}

	.grid-wrap {
		padding: 16px 0;
	}

	.section-title {
		margin: 0 0 8px;
		font-size: var(--text-md);
		line-height: var(--text-md--line-height);
		font-weight: 600;
		letter-spacing: var(--tracking-snug);
	}

	.ranking {
		padding: 16px 0;
		border-top: 1px solid var(--color-rule);
	}

	.ranking[hidden] {
		display: none;
	}

	.ranking-list {
		margin: 0;
	}

	.ranking-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 2px 16px;
		padding: 8px 0;
		border-top: 1px solid var(--color-rule);
	}

	.ranking-row:first-child {
		border-top: 0;
	}

	.ranking-row dt {
		color: var(--color-ink-2);
		font-size: 12px;
		line-height: 16px;
	}

	.ranking-value {
		margin: 0;
		font-size: 12px;
		line-height: 16px;
		text-align: right;
		white-space: nowrap;
	}

	.ranking-note {
		grid-column: 1 / -1;
		margin: 0;
		color: var(--color-ink-2);
		font-size: 13px;
		line-height: 20px;
	}

	.sections-section {
		padding: 16px 0;
		border-top: 1px solid var(--color-rule);
	}

	.table-wrap {
		overflow-x: auto;
	}

	.sections {
		width: 100%;
		border-collapse: collapse;
		color: var(--color-ink);
		font-size: 12px;
		line-height: 16px;
	}

	.sections th,
	.sections td {
		height: 36px;
		padding: 0 8px;
		border-bottom: 1px solid var(--color-rule);
		font-weight: 400;
		text-align: left;
		white-space: nowrap;
	}

	.sections thead th {
		color: var(--color-ink-3);
		font-weight: 500;
	}

	.sections .num {
		text-align: right;
	}

	.sections .crn {
		font-family: var(--font-sans);
		font-weight: 500;
	}

	.sections .course-cell {
		font-weight: 600;
	}

	.section-cell {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.section-name {
		font-family: var(--font-sans);
	}

	.enrolled-tag {
		height: 18px;
		padding: 0 4px;
		border-color: currentColor;
		color: var(--color-ok);
		font-size: var(--text-2xs);
		line-height: 1;
		font-weight: 500;
	}

	.section-row[data-selected='true'] {
		background-color: var(--color-row-selected);
	}

	.section-row[data-enrolled='true'] {
		background-color: var(--color-surface-2);
	}

	.actions-cell {
		text-align: right;
	}

	.row-actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 2px;
	}

	.row-exclude {
		min-height: 24px;
		padding: 0 6px;
		font-size: 12px;
	}

	.row-action {
		min-height: 24px;
		padding: 0 6px;
		font-size: 12px;
		gap: 4px;
	}

	.restriction-row td {
		height: auto;
		padding: 6px 8px 8px;
		white-space: normal;
	}

	.restriction-text {
		color: var(--color-warn);
		font-size: 12px;
		line-height: 16px;
	}

	.quota-group,
	.quota-restriction {
		display: block;
		font-size: 12px;
		line-height: 16px;
	}

	.quota-group {
		color: var(--color-ink-2);
	}

	.quota-restriction {
		color: var(--color-warn);
	}

	.state {
		max-width: 56ch;
		padding: 48px 0;
		border-top: 1px solid var(--color-rule);
	}

	.state-title {
		margin: 0;
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
	}

	.state-body {
		margin: 4px 0 0;
		color: var(--color-ink-2);
		font-size: 13px;
		line-height: 20px;
	}

	.state-list {
		margin: 8px 0 0;
		padding: 0;
		list-style: none;
		color: var(--color-ink-2);
		font-size: 13px;
		line-height: 20px;
	}

	.state-list li {
		padding: 4px 0;
	}

	.state .btn {
		margin-top: 12px;
	}

	.sheet-head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 16px;
		padding-bottom: 12px;
		border-bottom: 1px solid var(--color-rule);
	}

	.sheet-rank {
		margin: 0;
		font-size: 24px;
		line-height: 28px;
		font-weight: 500;
	}

	.view-toggle {
		display: flex;
		gap: 8px;
		padding: 12px 0;
	}

	.view-btn {
		border: 1px solid var(--color-control-border);
		color: var(--color-ink-2);
	}

	.view-btn[aria-pressed='true'] {
		border-color: var(--color-maroon);
		background-color: var(--color-maroon-tint);
		color: var(--color-maroon);
	}

	@media (min-width: 1024px) and (max-width: 1279.98px) {
		.index {
			overflow-x: auto;
			scroll-snap-type: x mandatory;
			overscroll-behavior-inline: contain;
		}

		.index-list {
			display: flex;
		}

		.index-list :global(li) {
			flex: 0 0 260px;
			border-right: 1px solid var(--color-rule);
			border-bottom: 0;
			scroll-snap-align: start;
		}
	}

	@media (min-width: 1280px) {
		.body {
			display: grid;
			grid-template-columns: var(--results-index-w) minmax(0, 1fr);
			align-items: start;
			gap: 16px;
		}

		.index {
			max-height: calc(100dvh - var(--header-h) - 160px);
			overflow-y: auto;
			overscroll-behavior-block: contain;
			border-right: 1px solid var(--color-rule);
			border-bottom: 0;
		}

		.preview {
			padding-left: 8px;
		}
	}

	@media (min-width: 1536px) {
		.body {
			grid-template-columns: var(--results-index-w-xl) minmax(0, 1fr);
		}
	}

	@media (max-width: 1023.98px) {
		.preview {
			display: none;
		}

		.controls {
			width: 100%;
		}

		.field {
			flex: 1 1 160px;
		}

		.filter,
		.sort {
			width: 100%;
		}

		.compare {
			flex: 0 0 auto;
		}

		.index {
			border-bottom: 0;
		}
	}

	@media (max-width: 767.98px) {
		.sections .course-cell {
			position: sticky;
			left: 0;
			z-index: 1;
			background-color: var(--color-surface);
		}

		.sections thead .course-cell {
			z-index: 2;
		}

		.sections .restriction-row td {
			position: static;
		}
	}

	@media print {
		.print,
		.body {
			display: block;
		}

		.preview {
			padding: 0;
		}

		.grid-wrap {
			padding: 0 0 12pt;
		}

		.sections-section {
			padding: 0;
			border-top: 0;
		}

		.table-wrap {
			overflow: visible;
		}

		.sections {
			min-width: 0;
		}

		.sections th,
		.sections td {
			border-bottom: 0.75pt solid #000000;
		}

		.preview-head,
		.ranking {
			display: none;
		}
	}
</style>
