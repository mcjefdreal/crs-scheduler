<script lang="ts">
	import type { BusyState, Course, Section } from '$lib/types';
	import { formatMeetingDays, formatTimeRange } from '$lib/format';
	import {
		buildTermCode,
		currentAyStart,
		parseTermCode,
		TERM_SEASONS,
		termLabel,
		type TermSeason
	} from '$lib/term';
	import Icon from './Icon.svelte';
	import LockButton from './LockButton.svelte';
	import Notice from './Notice.svelte';

	interface Props {
		courses: Course[];
		lockedCrns: number[];
		enrolledCrns?: number[];
		totalSections: number;
		busy: BusyState;
		fetchState: BusyState;
		refreshState: BusyState;
		courseName: string;
		termCode: string;
		courseNameError: string;
		onfetch: () => void;
		onrefresh: () => void;
		ontermchange: (code: string) => void;
		onremove: (id: string) => void;
		onpriority: (id: string, priority: number) => void;
		ontogglelock: (crn: number) => void;
		onexclude: (courseId: string, crn: number, excluded: boolean) => void;
		onclearLocks: () => void;
		onexcludeall: (id: string) => void;
		onincludeall: (id: string) => void;
		ontoggleenrolled?: (crn: number) => void;
		onclearenrolled?: () => void;
	}

	let {
		courses,
		lockedCrns,
		enrolledCrns = [],
		totalSections,
		busy,
		fetchState,
		refreshState,
		courseName = $bindable(''),
		termCode,
		courseNameError,
		onfetch,
		onrefresh,
		ontermchange,
		onremove,
		onpriority,
		ontogglelock,
		onexclude,
		onclearLocks,
		onexcludeall,
		onincludeall,
		ontoggleenrolled,
		onclearenrolled
	}: Props = $props();

	const uid = $props.id();
	const PRIORITIES = [1, 2, 3, 4, 5, 0] as const;

	let expandedId = $state<string | null>(null);
	let sectionSearch = $state('');
	let locksOpen = $state(false);

	const enrolledSet = $derived(new Set(enrolledCrns));
	/** An enrolled section is guaranteed, so it is not shown as merely locked. */
	const effectiveLockedCrns = $derived(lockedCrns.filter((crn) => !enrolledSet.has(crn)));
	const lockedSet = $derived(new Set(effectiveLockedCrns));
	const isFetching = $derived(fetchState.kind === 'running');
	const isRefreshing = $derived(refreshState.kind === 'running');
	const busyRunning = $derived(busy.kind === 'running');

	const fetchDisabled = $derived(isFetching);
	const refreshDisabled = $derived(isRefreshing || busyRunning);
	const termDisabled = $derived(isFetching || isRefreshing);

	const termParts = $derived(parseTermCode(termCode));
	const selectedYear = $derived(termParts?.ayStart ?? currentAyStart());
	const selectedSeason = $derived<TermSeason>(termParts?.season ?? 1);
	const MIN_SCHOOL_YEAR = 2010;
	const MAX_SCHOOL_YEAR = 2099;

	let yearDraft = $derived(String(selectedYear));

	const fetchOutcome = $derived(
		fetchState.kind === 'ok' || fetchState.kind === 'warn' || fetchState.kind === 'error'
	);
	const refreshOutcome = $derived(
		refreshState.kind === 'ok' || refreshState.kind === 'warn' || refreshState.kind === 'error'
	);

	const fetchProgressText = $derived(
		fetchState.progress
			? `Fetching page ${Math.min(fetchState.progress.done + 1, fetchState.progress.total)} of ${fetchState.progress.total}…`
			: fetchState.message || 'Fetching…'
	);

	const refreshProgressText = $derived(
		refreshState.progress
			? `Refreshing ${Math.min(Math.max(refreshState.progress.done, 1), refreshState.progress.total)} of ${refreshState.progress.total}…`
			: refreshState.message || 'Refreshing…'
	);

	const fetchFraction = $derived(
		fetchState.progress && fetchState.progress.total > 0
			? fetchState.progress.done / fetchState.progress.total
			: null
	);

	const courseMeta = $derived(
		new Map<string, { sections: number; restricted: number }>(
			courses.map((course) => {
				const restricted = course.sections.filter(
					(section) =>
						section.restrictions.trim().length > 0 || (section.quotas?.length ?? 0) > 0
				).length;
				return [course.id, { sections: course.sections.length, restricted }] as const;
			})
		)
	);

	const sectionIndex = $derived(
		new Map<number, { course: Course; section: Section }>(
			courses.flatMap((course) =>
				course.sections.map((section) => [section.crn, { course, section }] as const)
			)
		)
	);

	const courseEnrolled = $derived(
		new Map<string, number>(
			courses.map((course) => [
				course.id,
				course.sections.filter((section) => enrolledSet.has(section.crn)).length
			])
		)
	);

	const expandedCourse = $derived(courses.find((course) => course.id === expandedId) ?? null);

	const filteredSections = $derived.by(() => {
		if (!expandedCourse) return [];
		const term = sectionSearch.trim().toLowerCase();
		if (!term) return expandedCourse.sections;
		return expandedCourse.sections.filter(
			(section) =>
				section.code.toLowerCase().includes(term) ||
				String(section.crn).includes(term) ||
				section.instructor.toLowerCase().includes(term)
		);
	});

	function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
		return `${count} ${count === 1 ? singular : pluralForm}`;
	}

	function noticeKind(kind: BusyState['kind']): 'info' | 'ok' | 'warn' | 'danger' {
		if (kind === 'ok') return 'ok';
		if (kind === 'warn') return 'warn';
		if (kind === 'error') return 'danger';
		return 'info';
	}

	function meetingSummary(section: Section): string {
		if (section.meetings.length === 0) return 'No meeting time';
		return section.meetings
			.map((meeting) =>
				[
					formatMeetingDays(meeting.days),
					formatTimeRange(meeting.startMin, meeting.endMin),
					meeting.room
				]
					.filter(Boolean)
					.join(' ')
			)
			.join(' · ');
	}

	function toggleCourse(id: string) {
		if (expandedId === id) {
			expandedId = null;
		} else {
			expandedId = id;
			sectionSearch = '';
		}
	}

	function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (fetchDisabled) return;
		commitYear();
		onfetch();
	}

	function handleYearInput(event: Event) {
		const value = (event.currentTarget as HTMLInputElement).value;
		yearDraft = value.replace(/\D/g, '').slice(0, 4);
	}

	function commitYear() {
		if (termDisabled) return;
		const year = Number(yearDraft);
		if (!/^\d{4}$/.test(yearDraft) || year < MIN_SCHOOL_YEAR || year > MAX_SCHOOL_YEAR) {
			yearDraft = String(selectedYear);
			return;
		}
		ontermchange(buildTermCode(year, selectedSeason));
	}

	function handleSeasonChange(event: Event) {
		const season = Number((event.currentTarget as HTMLSelectElement).value);
		if (season !== 1 && season !== 2 && season !== 4) return;
		ontermchange(buildTermCode(selectedYear, season));
	}
</script>

<section class="rail-section" aria-labelledby={`${uid}-add-title`}>
	<h2 id={`${uid}-add-title`} class="rail-title">Add a course</h2>

	<form class="add-form" onsubmit={handleSubmit}>
		<div class="field">
			<label class="label" for={`${uid}-course-name`}>Course</label>
			<input
				id={`${uid}-course-name`}
				class="input"
				type="text"
				autocomplete="off"
				placeholder="Eng 13, CS 133"
				bind:value={courseName}
				aria-invalid={courseNameError ? 'true' : undefined}
				aria-describedby={courseNameError
					? `${uid}-course-name-error ${uid}-course-name-hint`
					: `${uid}-course-name-hint`}
			/>
			{#if courseNameError}
				<p id={`${uid}-course-name-error`} class="field-error" role="alert">{courseNameError}</p>
			{/if}
			<p id={`${uid}-course-name-hint`} class="meta">Comma-separate for batch fetch.</p>
		</div>

		<div class="field">
			<label class="label" for={`${uid}-school-year`}>School year</label>
			<div class="year-range">
				<input
					id={`${uid}-school-year`}
					class="input num year-input"
					type="text"
					inputmode="numeric"
					autocomplete="off"
					maxlength="4"
					placeholder={String(currentAyStart())}
					value={yearDraft}
					disabled={termDisabled}
					oninput={handleYearInput}
					onchange={commitYear}
					aria-describedby={`${uid}-school-year-hint`}
				/>
				<span class="year-sep" aria-hidden="true">–</span>
				<input
					class="input num year-input year-fixed"
					type="text"
					readonly
					tabindex="-1"
					value={selectedYear + 1}
					aria-label="End year"
					aria-describedby={`${uid}-school-year-hint`}
				/>
			</div>
			<p id={`${uid}-school-year-hint`} class="meta">Needed to fetch the correct class list.</p>
		</div>

		<div class="field">
			<label class="label" for={`${uid}-season`}>Term</label>
			<select
				id={`${uid}-season`}
				class="select"
				value={selectedSeason}
				disabled={termDisabled}
				onchange={handleSeasonChange}
				aria-describedby={`${uid}-term-hint`}
			>
				{#each TERM_SEASONS as season (season.value)}
					<option value={season.value}>{season.label}</option>
				{/each}
			</select>
			<p id={`${uid}-term-hint`} class="meta term-hint">
				<span class="mono">{termCode}</span> · {termLabel(termCode)}. Fetches and refreshes use this
				term.
			</p>
		</div>

		<div class="add-actions">
			<button type="submit" class="btn btn-secondary fetch-btn" disabled={fetchDisabled}>
				{isFetching ? 'Fetching…' : 'Fetch'}
			</button>
		</div>

		{#if isFetching}
			<p class="progress-text" aria-live="polite">{fetchProgressText}</p>
			<div
				class="progress-rule"
				data-mode={fetchFraction !== null && fetchFraction > 0 ? 'determinate' : 'indeterminate'}
				style={`--progress: ${fetchFraction ?? 0}`}
			></div>
		{/if}

		{#if fetchOutcome}
			<div class="notice-slot">
				<Notice
					kind={noticeKind(fetchState.kind)}
					title={fetchState.message}
					detail={fetchState.detail}
					items={fetchState.items}
				/>
			</div>
		{/if}
	</form>
</section>

<section class="rail-section" aria-labelledby={`${uid}-courses-title`}>
	<div class="section-head">
		<div class="head-text">
			<h2 id={`${uid}-courses-title`} class="rail-title">Courses</h2>
			<p class="meta">
				{plural(courses.length, 'course')} · {plural(totalSections, 'section')}
			</p>
		</div>
		<button
			type="button"
			class="btn btn-quiet refresh-btn"
			disabled={refreshDisabled}
			onclick={onrefresh}
		>
			Refresh
		</button>
	</div>

	{#if isRefreshing}
		<p class="progress-text" aria-live="polite">{refreshProgressText}</p>
	{/if}

	{#if refreshOutcome}
		<div class="notice-slot">
			<Notice
				kind={noticeKind(refreshState.kind)}
				title={refreshState.message}
				detail={refreshState.detail}
				items={refreshState.items}
			/>
		</div>
	{/if}

	{#if courses.length === 0}
		<div class="empty">
			<p class="empty-title">No courses yet</p>
			<p class="empty-body">Add a course above to see its sections here.</p>
		</div>
	{:else}
		<ul class="course-list">
			{#each courses as course (course.id)}
				{@const meta = courseMeta.get(course.id)}
				{@const open = expandedId === course.id}
				{@const enrolledCount = courseEnrolled.get(course.id) ?? 0}
				<li class="course" data-open={open ? 'true' : undefined}>
					<div class="course-row">
						<button
							type="button"
							class="course-toggle"
							aria-expanded={open}
							onclick={() => toggleCourse(course.id)}
						>
							<span class="chev" aria-hidden="true"><Icon name="chevron" size={16} /></span>
							<span class="course-text">
								<span class="course-name">{course.name}</span>
								<span class="course-meta">
									{plural(meta?.sections ?? course.sections.length, 'section')}{#if meta && meta.restricted > 0}
										· {meta.restricted} restricted{/if}{#if enrolledCount > 0}
										· {enrolledCount} enlisted{/if}
								</span>
							</span>
						</button>

						<div
							class="priority"
							role="group"
							aria-label={`Priority for ${course.name}. 1 = most important.`}
							title="1 = most important"
						>
							<span class="priority-label" aria-hidden="true">Priority</span>
							{#each PRIORITIES as value (value)}
								<button
									type="button"
									aria-pressed={course.priority === value}
									onclick={() => onpriority(course.id, value)}
								>
									{value === 0 ? '—' : value}
								</button>
							{/each}
						</div>

						<button
							type="button"
							class="icon-btn remove-btn"
							aria-label={`Remove ${course.name}`}
							onclick={() => onremove(course.id)}
						>
							<Icon name="close" size={16} />
						</button>
					</div>

					{#if open}
						<div class="sections">
							<div class="sections-head">
								<div class="search-field">
									<label class="label" for={`${uid}-section-search-${course.id}`}
										>Search sections</label
									>
									<input
										id={`${uid}-section-search-${course.id}`}
										class="input"
										type="search"
										autocomplete="off"
										placeholder="Course, class code, or instructor"
										bind:value={sectionSearch}
									/>
								</div>
								<div class="bulk">
									<button
										type="button"
										class="btn btn-danger bulk-btn"
										onclick={() => onexcludeall(course.id)}
									>
										Exclude all
									</button>
									<button
										type="button"
										class="btn btn-quiet bulk-btn"
										onclick={() => onincludeall(course.id)}
									>
										Include all
									</button>
								</div>
							</div>

							{#if sectionSearch.trim()}
								<p class="meta result-count">
									{filteredSections.length} of {course.sections.length} sections
								</p>
							{/if}

							<ul class="section-list">
								{#each filteredSections as section (section.crn)}
									{@const locked = lockedSet.has(section.crn)}
									{@const enrolled = enrolledSet.has(section.crn)}
									<li
										class="section-row"
										data-locked={locked ? 'true' : undefined}
										data-enrolled={enrolled ? 'true' : undefined}
										data-excluded={section.excluded ? 'true' : undefined}
									>
										<div class="section-main">
											<div class="section-line">
												<span class="section-code mono">{section.code}</span>
												<span class="section-crn mono">Class Code {section.crn}</span>
												{#if locked && !enrolled}
													<span class="tag locked-tag">Locked</span>
												{/if}
												{#if section.excluded && !enrolled}
													<span class="tag excluded-tag">Excluded</span>
												{/if}
											</div>
											<div class="section-line section-sub">
												<span class="section-instructor">{section.instructor || 'TBA'}</span>
												<span class="section-meeting">{meetingSummary(section)}</span>
											</div>
											{#if section.quotas && section.quotas.length > 0}
												<div class="section-quotas">
													{#each section.quotas as quota, quotaIndex (quotaIndex)}
														<span
															class="quota-item"
															title={`${quota.group || `Quota ${quotaIndex + 1}`} · ${quota.slotsLeft}/${quota.capacity} slots · demand ${quota.demand}${quota.restrictions ? ` · ${quota.restrictions}` : ''}`}
														>
															<span class="quota-line"
																>{quota.group || `Quota ${quotaIndex + 1}`} · {quota.slotsLeft}/{quota.capacity}
																slots · demand {quota.demand}</span
															>
															{#if quota.restrictions}
																<span class="quota-line quota-restriction"
																	>{quota.restrictions}</span
																>
															{/if}
														</span>
													{/each}
												</div>
											{/if}
										</div>
										<div class="section-side">
											{#if !(section.quotas && section.quotas.length > 0)}
												<span class="section-slots"
													>{section.slotsLeft}/{section.capacity}</span
												>
											{/if}
											{#if enrolled}
												<button
													type="button"
													class="tag enrolled-tag enrolled-toggle"
													aria-pressed="true"
													aria-label={`Unmark class code ${section.crn} as already enlisted`}
													title="Unmark as enlisted"
													onclick={() => ontoggleenrolled?.(section.crn)}
												>
													Enlisted
												</button>
											{:else}
												<LockButton
													{locked}
													label={locked ? `Unlock ${section.code}` : `Lock ${section.code}`}
													title={locked
														? 'Unlock this section so it can be left out'
														: 'Lock this section into every schedule'}
													ontoggle={() => ontogglelock(section.crn)}
													size="sm"
												/>
												<button
													type="button"
													class="enroll-toggle"
													aria-pressed="false"
													aria-label={`Mark class code ${section.crn} as already enlisted`}
													title="Mark as enlisted"
													onclick={() => ontoggleenrolled?.(section.crn)}
												>
													<Icon name="check" size={16} />
												</button>
												<button
													type="button"
													class="exclude-toggle"
													data-excluded={section.excluded ? 'true' : undefined}
													aria-pressed={section.excluded}
													aria-label={section.excluded
														? `Include ${section.code} in generated schedules`
														: `Exclude ${section.code} from generated schedules`}
													title={section.excluded
														? 'Include in generated schedules'
														: 'Exclude from generated schedules'}
													onclick={() =>
														onexclude(course.id, section.crn, !section.excluded)}
												>
													<Icon name={section.excluded ? 'plus' : 'close'} size={16} />
												</button>
											{/if}
										</div>
									</li>
								{:else}
									<li class="empty-row">
										{#if sectionSearch.trim()}
											No sections match “{sectionSearch.trim()}”.
										{:else}
											No sections in this course.
										{/if}
									</li>
								{/each}
							</ul>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</section>

{#if enrolledCrns.length > 0}
	<section class="rail-section" aria-labelledby={`${uid}-enrolled-title`}>
		<h2 id={`${uid}-enrolled-title`} class="sr-only">Already enlisted sections</h2>
		<div class="locked-head">
			<div class="head-text">
				<p class="enrolled-title">{enrolledCrns.length} already enlisted</p>
				<p class="meta">Guaranteed in every schedule. Skipped by the chance estimate.</p>
			</div>
			<button type="button" class="btn btn-quiet clear-btn" onclick={() => onclearenrolled?.()}>
				Clear
			</button>
		</div>

		<ul class="locked-list enrolled-list">
			{#each enrolledCrns as crn (crn)}
				{@const entry = sectionIndex.get(crn)}
				<li class="locked-row enrolled-row">
					<div class="locked-info">
						{#if entry}
							<span class="locked-code mono">{entry.section.code}</span>
							<span class="locked-meta">
								{entry.course.name} · Class Code <span class="mono">{crn}</span>
							</span>
						{:else}
							<span class="locked-code mono">Class Code {crn}</span>
							<span class="locked-meta">Not in any loaded course</span>
						{/if}
					</div>
					<button
						type="button"
						class="icon-btn unenroll-btn"
						aria-label={`Unmark class code ${crn} as already enlisted`}
						title="Unmark as enlisted"
						onclick={() => ontoggleenrolled?.(crn)}
					>
						<Icon name="close" size={16} />
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if effectiveLockedCrns.length > 0}
	<section class="rail-section" aria-labelledby={`${uid}-locks-title`}>
		<h2 id={`${uid}-locks-title`} class="sr-only">Locked sections</h2>
		<div class="locked-head">
			<button
				type="button"
				class="btn btn-quiet locked-toggle"
				aria-expanded={locksOpen}
				onclick={() => (locksOpen = !locksOpen)}
			>
				<span class="chev" data-open={locksOpen ? 'true' : undefined} aria-hidden="true">
					<Icon name="chevron" size={16} />
				</span>
				{plural(effectiveLockedCrns.length, 'locked section')}
			</button>
			<button type="button" class="btn btn-quiet clear-btn" onclick={onclearLocks}>Clear</button>
		</div>

		{#if locksOpen}
			<ul class="locked-list">
				{#each effectiveLockedCrns as crn (crn)}
					{@const entry = sectionIndex.get(crn)}
					<li class="locked-row">
						<div class="locked-info">
							{#if entry}
								<span class="locked-code mono">{entry.section.code}</span>
								<span class="locked-meta">
									{entry.course.name} · Class Code <span class="mono">{crn}</span>
								</span>
							{:else}
								<span class="locked-code mono">Class Code {crn}</span>
								<span class="locked-meta">Not in any loaded course</span>
							{/if}
						</div>
						<LockButton
							locked
							label={`Unlock class code ${crn}`}
							ontoggle={() => ontogglelock(crn)}
							size="sm"
						/>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}

<style>
	.rail-section {
		padding: 24px 0;
		border-top: 1px solid var(--color-rule);
	}

	.rail-section:first-child {
		padding-top: 0;
		border-top: 0;
	}

	.rail-section:last-child {
		padding-bottom: 0;
	}

	.rail-title {
		margin: 0;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
	}

	.add-form {
		display: flex;
		flex-direction: column;
		gap: 16px;
		margin-top: 12px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.year-range {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.year-input {
		flex: 1 1 0;
		width: auto;
		min-width: 0;
		text-align: center;
	}

	.year-fixed {
		border-color: var(--color-rule);
		background-color: var(--color-surface-2);
		color: var(--color-ink-3);
	}

	.year-sep {
		color: var(--color-ink-3);
	}

	.term-hint {
		margin: 0;
	}

	.field-error {
		margin: 0;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-danger);
	}

	.add-actions {
		display: flex;
		justify-content: flex-end;
	}

	.fetch-btn {
		min-width: 96px;
	}

	.progress-text {
		margin: 0;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-3);
	}

	.progress-rule {
		position: relative;
		height: 2px;
		overflow: hidden;
		background-color: var(--color-rule);
	}

	.progress-rule::after {
		position: absolute;
		inset: 0;
		background-color: var(--color-maroon);
		transform-origin: left;
		content: '';
	}

	.progress-rule[data-mode='determinate']::after {
		transform: scaleX(var(--progress, 0));
		transition: transform var(--dur-2) var(--ease-out);
	}

	.progress-rule[data-mode='indeterminate']::after {
		animation: progress-loop 1s linear infinite;
	}

	@keyframes progress-loop {
		0% {
			transform: translateX(-100%) scaleX(0.35);
		}
		100% {
			transform: translateX(100%) scaleX(0.35);
		}
	}

	.notice-slot {
		margin-top: 4px;
	}

	.section-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}

	.head-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.head-text p {
		margin: 0;
	}

	.refresh-btn {
		flex: none;
		margin: -6px -8px 0 0;
	}

	.empty {
		padding-top: 16px;
		margin-top: 12px;
		border-top: 1px solid var(--color-rule);
	}

	.empty-title {
		margin: 0;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
	}

	.empty-body {
		margin: 4px 0 0;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		color: var(--color-ink-2);
	}

	.course-list {
		margin: 4px 0 0;
		padding: 0;
		list-style: none;
	}

	.course {
		border-bottom: 1px solid var(--color-rule);
	}

	.course[data-open='true'] {
		border-bottom: 0;
	}

	.course-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		min-height: 44px;
		padding: 8px 0;
	}

	.course-toggle {
		display: flex;
		flex: 1 1 140px;
		align-items: center;
		gap: 8px;
		min-width: 0;
		min-height: 32px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-xs);
		background-color: transparent;
		color: inherit;
		text-align: left;
		cursor: pointer;
	}

	.course-toggle:hover .chev {
		color: var(--color-ink);
	}

	.chev {
		display: inline-flex;
		flex: none;
		color: var(--color-ink-3);
		transition: transform var(--dur-1) var(--ease-out);
	}

	.course-toggle[aria-expanded='true'] .chev {
		transform: rotate(90deg);
	}

	.course-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.course-name {
		overflow: hidden;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.course-meta {
		overflow: hidden;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-3);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.priority {
		display: flex;
		flex: none;
		align-items: center;
		margin-left: auto;
	}

	.priority-label {
		flex: none;
		margin-right: 5px;
		color: var(--color-ink-3);
		font-size: 10px;
		line-height: 12px;
		font-weight: 400;
		white-space: nowrap;
	}

	.priority button {
		width: 28px;
		height: 28px;
		margin-left: -1px;
		padding: 0;
		border: 1px solid var(--color-control-border);
		border-radius: 0;
		background-color: var(--color-surface);
		color: var(--color-ink-2);
		font-size: var(--text-xs);
		line-height: 1;
		cursor: pointer;
	}

	.priority button:first-child {
		margin-left: 0;
		border-top-left-radius: var(--radius-xs);
		border-bottom-left-radius: var(--radius-xs);
	}

	.priority button:last-child {
		border-top-right-radius: var(--radius-xs);
		border-bottom-right-radius: var(--radius-xs);
	}

	.priority button:hover {
		background-color: var(--color-row-hover);
		color: var(--color-ink);
	}

	.priority button[aria-pressed='true'] {
		position: relative;
		border-color: var(--color-maroon);
		background-color: var(--color-maroon-tint);
		color: var(--color-maroon);
		font-weight: 600;
	}

	.icon-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: none;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-xs);
		background-color: transparent;
		color: var(--color-ink-3);
		cursor: pointer;
	}

	.icon-btn:hover {
		background-color: var(--color-danger-wash);
		color: var(--color-danger);
	}

	.remove-btn {
		margin-left: auto;
	}

	.sections {
		border-top: 1px solid var(--color-rule);
		border-bottom: 1px solid var(--color-rule);
		background-color: var(--color-surface-2);
	}

	.sections-head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 8px;
		padding: 12px 12px 8px;
	}

	.search-field {
		display: flex;
		flex: 1 1 160px;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}

	.bulk {
		display: flex;
		flex: none;
		gap: 4px;
		margin-left: auto;
	}

	.bulk-btn {
		min-height: 32px;
		padding: 0 8px;
		font-size: var(--text-xs);
	}

	.result-count {
		margin: 0;
		padding: 0 12px 4px;
	}

	.section-list {
		max-height: 320px;
		margin: 0;
		padding: 0;
		overflow-y: auto;
		list-style: none;
		border-top: 1px solid var(--color-rule);
	}

	.section-row {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 56px;
		padding: 8px 12px;
		border-bottom: 1px solid var(--color-rule);
	}

	.section-row:last-child {
		border-bottom: 0;
	}

	.section-row[data-locked='true'] {
		background-color: var(--color-maroon-tint);
	}

	.section-row[data-excluded='true'] {
		background-color: var(--color-danger-wash);
	}

	.section-row[data-enrolled='true'] {
		background-color: var(--color-surface-2);
	}

	.section-main {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.section-line {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.section-line:not(.section-sub) {
		flex-wrap: wrap;
		row-gap: 0;
	}

	.section-code {
		flex: 0 0 auto;
		overflow: hidden;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.section-crn {
		flex: none;
		font-size: var(--text-2xs);
		line-height: var(--text-2xs--line-height);
		color: var(--color-ink-3);
	}

	.locked-tag {
		height: 18px;
		padding: 0 4px;
		border-color: currentColor;
		color: var(--color-maroon);
		font-size: var(--text-2xs);
		line-height: 1;
		font-weight: 500;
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

	.excluded-tag {
		height: 18px;
		padding: 0 4px;
		border-color: currentColor;
		color: var(--color-danger);
		font-size: var(--text-2xs);
		line-height: 1;
		font-weight: 500;
	}

	.section-sub {
		color: var(--color-ink-3);
	}

	.section-quotas {
		display: flex;
		flex-direction: column;
		gap: 1px;
		color: var(--color-ink-3);
		font-size: var(--text-2xs);
		line-height: var(--text-2xs--line-height);
	}

	.quota-item {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.quota-line {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.quota-restriction {
		color: var(--color-warn);
	}

	.section-instructor {
		overflow: hidden;
		flex: 0 1 auto;
		font-size: 13px;
		line-height: 20px;
		color: var(--color-ink-2);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.section-meeting {
		overflow: hidden;
		flex: 1 1 auto;
		min-width: 0;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-3);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.section-side {
		display: flex;
		flex: none;
		align-items: center;
		gap: 4px;
	}

	.section-slots {
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-2);
		white-space: nowrap;
	}

	.enroll-toggle {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-xs);
		background-color: transparent;
		color: var(--color-ink-3);
		cursor: pointer;
	}

	.enroll-toggle:hover {
		background-color: var(--color-row-hover);
		color: var(--color-ink);
	}

	.exclude-toggle {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 1px solid var(--color-rule);
		border-radius: var(--radius-xs);
		background-color: var(--color-surface);
		color: var(--color-ink-2);
		cursor: pointer;
	}

	.exclude-toggle:hover {
		border-color: var(--color-control-border);
		background-color: var(--color-row-hover);
		color: var(--color-ink);
	}

	.exclude-toggle[data-excluded='true'] {
		border-color: var(--color-danger);
		background-color: transparent;
		color: var(--color-danger);
	}

	.exclude-toggle[data-excluded='true']:hover {
		background-color: var(--color-danger-wash);
	}

	.enrolled-toggle {
		cursor: pointer;
		background-color: transparent;
	}

	.enrolled-toggle:hover {
		background-color: var(--color-surface);
	}

	@media (max-width: 1023.98px) {
		.enrolled-toggle {
			height: 44px;
			min-width: 64px;
			padding: 0 8px;
		}
	}

	.empty-row {
		padding: 12px;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-3);
		border-top: 1px solid var(--color-rule);
	}

	.locked-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.enrolled-title {
		margin: 0;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
	}

	.locked-toggle {
		min-width: 0;
		padding: 0 8px 0 0;
	}

	.locked-toggle .chev[data-open='true'] {
		transform: rotate(90deg);
	}

	.clear-btn {
		flex: none;
	}

	.locked-list {
		margin: 4px 0 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--color-rule);
	}

	.locked-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-height: 40px;
		border-bottom: 1px solid var(--color-rule);
	}

	.enrolled-row {
		background-color: var(--color-surface-2);
	}

	.unenroll-btn:hover {
		background-color: var(--color-danger-wash);
		color: var(--color-danger);
	}

	.locked-row:last-child {
		border-bottom: 0;
	}

	.locked-info {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.locked-code {
		overflow: hidden;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.locked-meta {
		overflow: hidden;
		font-size: var(--text-2xs);
		line-height: var(--text-2xs--line-height);
		color: var(--color-ink-3);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	@media (max-width: 1023.98px) {
		.priority {
			flex: 1 1 100%;
			order: 3;
			margin-left: 0;
		}

		.priority button {
			flex: 1 1 0;
			width: auto;
			height: 44px;
			font-size: var(--text-sm);
		}

		.remove-btn {
			width: 44px;
			height: 44px;
		}

		.course-toggle {
			min-height: 44px;
		}

		.bulk-btn {
			min-height: 44px;
			font-size: var(--text-sm);
		}

		.enroll-toggle {
			width: 44px;
			height: 44px;
		}

		.exclude-toggle {
			width: 44px;
			height: 44px;
		}

		.unenroll-btn {
			width: 44px;
			height: 44px;
		}
	}
</style>
