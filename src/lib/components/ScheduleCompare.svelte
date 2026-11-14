<script lang="ts">
	import type { Course, Schedule, Section } from '$lib/types';
	import { MediaQuery } from 'svelte/reactivity';
	import { formatMeetingDays, formatTimeRange } from '$lib/format';
	import Dialog from './Dialog.svelte';
	import TimelineGrid, { computeBounds } from './TimelineGrid.svelte';

	interface Props {
		schedules: Schedule[];
		courses: Course[];
		enrolledCrns?: number[];
		onclose: () => void;
	}

	let { schedules, courses, enrolledCrns = [], onclose }: Props = $props();

	const MAX_PANES = 3;
	const uid = $props.id();

	const enrolledSet = $derived(new Set(enrolledCrns));

	/** The page enforces the 2–3 selection cap; this only guards the display. */
	const compared = $derived(schedules.slice(0, MAX_PANES));

	const courseByCrn = $derived.by(() => {
		const byCrn: Record<string, Course> = {};
		for (const course of courses) {
			for (const section of course.sections) byCrn[section.crn] = course;
		}
		return byCrn;
	});

	/** One shared time window for every pane so the grids align row for row. */
	const bounds = $derived(
		computeBounds(compared.flatMap((schedule) => schedule.sections.flatMap((s) => s.meetings)))
	);

	interface CompareCell {
		section: Section | null;
		differs: boolean;
	}

	interface CompareRow {
		name: string;
		cells: CompareCell[];
	}

	function sectionKey(section: Section | null): string {
		return section ? String(section.crn) : '';
	}

	/**
	 * A cell differs when its section is not the row's majority choice. When
	 * every section is distinct, every cell is marked, because each one
	 * differs from at least one other.
	 */
	function markDifferences(sections: Array<Section | null>): boolean[] {
		const keys = sections.map(sectionKey);
		const distinct = keys.filter((key, index) => keys.indexOf(key) === index);
		if (distinct.length <= 1) return keys.map(() => false);
		const counts = keys.map((key) => keys.filter((other) => other === key).length);
		const max = Math.max(...counts);
		if (max === 1) return keys.map(() => true);
		return counts.map((count) => count < max);
	}

	const rows = $derived.by<CompareRow[]>(() => {
		const names: string[] = [];
		const bySchedule = compared.map((schedule) => {
			const byCourse: Record<string, Section> = {};
			for (const section of schedule.sections) {
				const name = courseByCrn[section.crn]?.name ?? section.code;
				if (!names.includes(name)) names.push(name);
				byCourse[name] = section;
			}
			return byCourse;
		});

		return names.sort((a, b) => a.localeCompare(b)).map((name) => {
			const sections = bySchedule.map((byCourse) => byCourse[name] ?? null);
			const differs = markDifferences(sections);
			return {
				name,
				cells: sections.map((section, index) => ({ section, differs: differs[index] }))
			};
		});
	});

	function meetingLines(section: Section): string[] {
		return section.meetings.map((meeting) =>
			`${formatMeetingDays(meeting.days)} ${formatTimeRange(meeting.startMin, meeting.endMin)}`.trim()
		);
	}

	function chance(schedule: Schedule): string {
		return `${(schedule.probability * 100).toFixed(1)}%`;
	}

	/* Tabs replace side-by-side panes below 768px. */
	const narrow = new MediaQuery('(max-width: 767.98px)');
	let active = $state(0);

	const activeIndex = $derived(Math.max(0, Math.min(active, compared.length - 1)));

	function handleTabKey(event: KeyboardEvent, index: number) {
		const count = compared.length;
		if (count === 0) return;
		let next = index;
		if (event.key === 'ArrowRight') next = (index + 1) % count;
		else if (event.key === 'ArrowLeft') next = (index - 1 + count) % count;
		else if (event.key === 'Home') next = 0;
		else if (event.key === 'End') next = count - 1;
		else return;
		event.preventDefault();
		active = next;
		document.getElementById(`${uid}-tab-${next}`)?.focus();
	}
</script>

{#snippet pane(schedule: Schedule, index: number)}
	<header class="pane-head">
		<span class="pane-rank">#{index + 1}</span>
		<span class="pane-chance">
			<span class="label">Chance</span>
			<span class="pane-chance-value">{chance(schedule)}</span>
		</span>
	</header>
	<div class="pane-grid">
		<TimelineGrid
			sections={schedule.sections}
			startMin={bounds.start}
			endMin={bounds.end}
			readonly
			label={`Schedule ${index + 1} timetable`}
		/>
	</div>
{/snippet}

<Dialog open title="Compare schedules" size="xl" {onclose}>
	<div class="compare">
		{#if narrow.current}
			<div class="tabs" role="tablist" aria-label="Compared schedules">
				{#each compared as _, index (index)}
					<button
						type="button"
						role="tab"
						class="tab"
						id={`${uid}-tab-${index}`}
						aria-selected={activeIndex === index}
						aria-controls={`${uid}-panel-${index}`}
						tabindex={activeIndex === index ? 0 : -1}
						onclick={() => (active = index)}
						onkeydown={(event) => handleTabKey(event, index)}
					>
						Schedule {index + 1}
					</button>
				{/each}
			</div>

			{#each compared as schedule, index (schedule.id)}
				<div
					class="pane"
					role="tabpanel"
					id={`${uid}-panel-${index}`}
					aria-labelledby={`${uid}-tab-${index}`}
					tabindex="0"
					hidden={activeIndex !== index}
				>
					{@render pane(schedule, index)}
				</div>
			{/each}
		{:else}
			<div class="panes" style="--pane-count: {compared.length}">
				{#each compared as schedule, index (schedule.id)}
					<section class="pane" aria-label={`Schedule ${index + 1}`}>
						{@render pane(schedule, index)}
					</section>
				{/each}
			</div>
		{/if}

		<section class="diff" aria-labelledby={`${uid}-diff-heading`}>
			<h3 class="diff-heading" id={`${uid}-diff-heading`}>Sections by course</h3>
			<div class="diff-scroll">
				<table class="diff-table">
					<caption class="sr-only">
						The section each compared schedule uses for every course
					</caption>
					<thead>
						<tr>
							<th scope="col" class="diff-course">Course</th>
							{#each compared as _, index (index)}
								<th scope="col">Schedule {index + 1}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each rows as row (row.name)}
							<tr>
								<th scope="row" class="diff-course">{row.name}</th>
								{#each row.cells as cell, index (index)}
									<td>
										<div class={['cell-inner', { differs: cell.differs }]}>
											{#if cell.section}
												<span class="cell-head">
													<span class="cell-code">{cell.section.code}</span>
													{#if enrolledSet.has(cell.section.crn)}
														<span class="tag cell-enrolled">Enrolled</span>
													{/if}
												</span>
												{#each meetingLines(cell.section) as line, lineIndex (lineIndex)}
													<span class="cell-time">{line}</span>
												{/each}
											{:else}
												<span class="cell-empty">—</span>
											{/if}
											{#if cell.differs}
												<span class="tag cell-tag">Differs</span>
											{/if}
										</div>
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	</div>

	{#snippet footer()}
		<button type="button" class="btn btn-secondary" onclick={onclose}>Close</button>
	{/snippet}
</Dialog>

<style>
	.compare {
		display: flex;
		flex-direction: column;
		gap: 28px;
	}

	.tabs {
		display: flex;
		border-bottom: 1px solid var(--color-rule);
	}

	.tab {
		min-height: var(--control-h-touch);
		padding: 0 12px;
		border: 0;
		border-bottom: 2px solid transparent;
		background: transparent;
		color: var(--color-ink-3);
		font-family: var(--font-sans);
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 500;
		cursor: pointer;
	}

	.tab[aria-selected='true'] {
		border-bottom-color: var(--color-ink);
		color: var(--color-ink);
		font-weight: 600;
	}

	.panes {
		display: grid;
		grid-template-columns: repeat(var(--pane-count, 1), minmax(0, 1fr));
		gap: 20px;
	}

	.pane {
		min-width: 0;
	}

	.pane-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		padding: 4px 0 10px;
		border-bottom: 1px solid var(--color-rule-strong);
	}

	.pane-rank {
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
		color: var(--color-ink);
	}

	.pane-chance {
		display: flex;
		align-items: baseline;
		gap: 6px;
	}

	.pane-chance-value {
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
		color: var(--color-ink);
	}

	.pane-grid {
		margin-top: 12px;
	}

	.diff-heading {
		margin: 0 0 10px;
		font-size: var(--text-md);
		line-height: var(--text-md--line-height);
		font-weight: 600;
		letter-spacing: var(--tracking-snug);
		color: var(--color-ink);
	}

	.diff-scroll {
		overflow-x: auto;
		overscroll-behavior-x: contain;
	}

	.diff-table {
		width: 100%;
		min-width: 620px;
		border-collapse: separate;
		border-spacing: 0;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		text-align: left;
	}

	.diff-table th,
	.diff-table td {
		padding: 10px 16px 12px 0;
		border-bottom: 1px solid var(--color-rule);
		vertical-align: top;
		text-align: left;
	}

	.diff-table thead th {
		padding-top: 8px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--color-rule-strong);
		color: var(--color-ink-3);
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		font-weight: 500;
		white-space: nowrap;
	}

	.diff-course {
		position: sticky;
		left: 0;
		z-index: 1;
		width: 160px;
		min-width: 160px;
		padding-right: 16px;
		border-right: 1px solid var(--color-rule);
		background: var(--color-surface);
		color: var(--color-ink);
		font-weight: 500;
	}

	.diff-table tbody .diff-course {
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
	}

	.diff-table thead .diff-course {
		z-index: 2;
	}

	.cell-inner {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
	}

	.cell-inner.differs {
		padding-top: 8px;
		border-top: 1px solid var(--color-warn);
	}

	.cell-code {
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
		color: var(--color-ink);
	}

	.cell-head {
		display: inline-flex;
		align-items: baseline;
		gap: 6px;
	}

	.cell-enrolled {
		height: 18px;
		padding: 0 4px;
		border-color: currentColor;
		color: var(--color-ok);
		font-size: var(--text-2xs);
		line-height: 1;
		font-weight: 500;
	}

	.cell-time {
		font-size: var(--text-2xs);
		line-height: var(--text-2xs--line-height);
		color: var(--color-ink-3);
	}

	.cell-empty {
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		color: var(--color-ink-3);
	}

	.cell-inner.differs .cell-code,
	.cell-inner.differs .cell-time,
	.cell-inner.differs .cell-empty {
		color: var(--color-warn);
	}

	.cell-tag {
		margin-top: 4px;
		color: var(--color-warn);
	}

	@media (max-width: 767.98px) {
		.diff-table {
			min-width: 560px;
		}
	}
</style>
