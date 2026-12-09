<script lang="ts">
	import { formatTime } from '$lib/format';
	import Icon from './Icon.svelte';
	import Pe2Monitor from './Pe2Monitor.svelte';

	interface Props {
		earliestStartMin: number | undefined;
		minGapMinutes: number | undefined;
		daysOff: number[];
		excludedInstructors: string[];
		includeZeroSlot: boolean;
		termCode: string;
		ontoggleDay: (day: number) => void;
		onaddInstructor: (name: string) => void;
		onremoveInstructor: (name: string) => void;
	}

	let {
		earliestStartMin = $bindable(undefined),
		minGapMinutes = $bindable(undefined),
		daysOff,
		excludedInstructors,
		includeZeroSlot = $bindable(false),
		termCode,
		ontoggleDay,
		onaddInstructor,
		onremoveInstructor
	}: Props = $props();

	const uid = $props.id();

	let instructorDraft = $state('');

	const EARLY_OPTIONS = Array.from({ length: 11 }, (_, index) => 420 + index * 30);

	const DAY_OPTIONS = [
		{ value: 0, label: 'M', name: 'Monday' },
		{ value: 1, label: 'Tu', name: 'Tuesday' },
		{ value: 2, label: 'W', name: 'Wednesday' },
		{ value: 3, label: 'Th', name: 'Thursday' },
		{ value: 4, label: 'F', name: 'Friday' },
		{ value: 5, label: 'S', name: 'Saturday' }
	];

	function addInstructor() {
		const name = instructorDraft.trim();
		if (!name) return;
		onaddInstructor(name);
		instructorDraft = '';
	}

	function handleInstructorKeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		addInstructor();
	}
</script>

<div class="preferences">
	<details class="prefs-group" open>
		<summary class="group-summary">
			<span class="group-title">Hard filters</span>
			<span class="group-chevron" aria-hidden="true"><Icon name="chevron" size={16} /></span>
		</summary>
		<div class="group-body">
			<p class="group-note meta">These remove sections from every result.</p>

			<div class="fields">
				<div class="field">
					<label class="label" for={`${uid}-min-gap`}>Minimum gap between classes</label>
					<div class="input-suffix">
						<input
							id={`${uid}-min-gap`}
							class="input"
							type="number"
							inputmode="numeric"
							min="0"
							max="120"
							step="5"
							bind:value={minGapMinutes}
							aria-describedby={`${uid}-min-gap-help`}
						/>
						<span class="suffix" aria-hidden="true">min</span>
					</div>
					<p id={`${uid}-min-gap-help`} class="meta">Schedules with less are removed.</p>
				</div>

				<div class="field">
					<label class="label" for={`${uid}-instructor`}>Excluded instructors</label>
					<div class="inline-field">
						<input
							id={`${uid}-instructor`}
							class="input"
							type="text"
							autocomplete="off"
							placeholder="Instructor name"
							bind:value={instructorDraft}
							onkeydown={handleInstructorKeydown}
							aria-describedby={`${uid}-instructor-help`}
						/>
						<button
							type="button"
							class="btn btn-secondary add-btn"
							disabled={!instructorDraft.trim()}
							onclick={addInstructor}
						>
							Add
						</button>
					</div>

					{#if excludedInstructors.length > 0}
						<ul class="tags" aria-label="Excluded instructors">
							{#each excludedInstructors as instructor (instructor)}
								<li>
									<span class="tag instructor-tag">
										<span class="tag-name">{instructor}</span>
										<button
											type="button"
											class="tag-remove"
											aria-label={`Remove ${instructor}`}
											onclick={() => onremoveInstructor(instructor)}
										>
											<Icon name="close" size={16} />
										</button>
									</span>
								</li>
							{/each}
						</ul>
					{/if}

					<p id={`${uid}-instructor-help`} class="meta">Exact name match.</p>
				</div>

				<div>
					<label class="check-row" for={`${uid}-zero-slot`}>
						<input
							id={`${uid}-zero-slot`}
							class="checkbox"
							type="checkbox"
							bind:checked={includeZeroSlot}
							aria-describedby={`${uid}-zero-slot-help ${uid}-zero-slot-enrolled-help`}
						/>
						<span class="check-title">Include full sections</span>
					</label>
					<p id={`${uid}-zero-slot-help`} class="meta check-help">
						Include sections with 0 slots. Use this for classes you are already enlisted in.
					</p>
					<p id={`${uid}-zero-slot-enrolled-help`} class="meta check-help">
						Not needed for classes you mark as enlisted.
					</p>
				</div>
			</div>
		</div>
	</details>

	<details class="prefs-group" open>
		<summary class="group-summary">
			<span class="group-title">Ranking preferences</span>
			<span class="group-chevron" aria-hidden="true"><Icon name="chevron" size={16} /></span>
		</summary>
		<div class="group-body">
			<p class="group-note meta">These change the ranking only. Nothing is removed.</p>

			<div class="fields">
				<div class="field">
					<label class="label" for={`${uid}-earliest`}>No classes before</label>
					<select
						id={`${uid}-earliest`}
						class="select"
						bind:value={earliestStartMin}
						aria-describedby={`${uid}-earliest-help`}
					>
						<option value={undefined}>None</option>
						{#each EARLY_OPTIONS as minutes (minutes)}
							<option value={minutes}>{formatTime(minutes)}</option>
						{/each}
					</select>
					<p id={`${uid}-earliest-help`} class="meta">
						Soft: early sections rank lower, they are not removed.
					</p>
				</div>

				<fieldset class="days-field">
					<legend class="label">Days off</legend>
					<div class="days">
						{#each DAY_OPTIONS as day (day.value)}
							<button
								type="button"
								class="day-toggle"
								aria-pressed={daysOff.includes(day.value)}
								aria-label={day.name}
								onclick={() => ontoggleDay(day.value)}
							>
								{day.label}
							</button>
						{/each}
					</div>
					<p class="meta days-help">Soft: each occupied chosen day lowers the ranking.</p>
				</fieldset>
			</div>
		</div>
	</details>

	<Pe2Monitor {termCode} />
</div>

<style>
	.preferences {
		display: flex;
		flex-direction: column;
	}

	.prefs-group {
		border-top: 1px solid var(--color-rule);
	}

	.prefs-group:first-child {
		border-top: 0;
	}

	.group-summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 20px 0;
		list-style: none;
		cursor: pointer;
	}

	.prefs-group:first-child .group-summary {
		padding-top: 0;
	}

	.group-summary::-webkit-details-marker {
		display: none;
	}

	.group-summary:focus-visible {
		outline: var(--focus-ring);
		outline-offset: var(--focus-offset);
		border-radius: var(--radius-xs);
	}

	.group-summary:hover .group-chevron {
		color: var(--color-ink);
	}

	.group-chevron {
		display: inline-flex;
		flex: none;
		color: var(--color-ink-3);
	}

	.prefs-group[open] .group-chevron {
		transform: rotate(90deg);
	}

	.group-body {
		padding-bottom: 20px;
	}

	.group-title {
		margin: 0;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
	}

	.group-note {
		margin: 0;
	}

	.fields {
		display: flex;
		flex-direction: column;
		gap: 16px;
		margin-top: 16px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.input-suffix {
		position: relative;
	}

	.input-suffix .input {
		padding-right: 44px;
	}

	.suffix {
		position: absolute;
		top: 50%;
		right: 10px;
		font-size: var(--text-xs);
		line-height: 1;
		color: var(--color-ink-3);
		transform: translateY(-50%);
		pointer-events: none;
	}

	.inline-field {
		display: flex;
		gap: 8px;
	}

	.inline-field .input {
		flex: 1 1 auto;
		min-width: 0;
	}

	.add-btn {
		flex: none;
	}

	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.instructor-tag {
		color: var(--color-ink-2);
	}

	.tag-name {
		overflow: hidden;
		max-width: 180px;
		text-overflow: ellipsis;
	}

	.tag-remove {
		position: relative;
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 16px;
		height: 16px;
		padding: 0;
		border: 0;
		background-color: transparent;
		color: inherit;
		cursor: pointer;
	}

	.tag-remove::before {
		position: absolute;
		top: 50%;
		left: 50%;
		width: 44px;
		height: 44px;
		transform: translate(-50%, -50%);
		content: '';
	}

	.tag-remove:hover {
		color: var(--color-danger);
	}

	.check-row {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		min-height: 32px;
		cursor: pointer;
	}

	.checkbox {
		appearance: none;
		flex: none;
		width: 16px;
		height: 16px;
		margin: 2px 0 0;
		border: 1.5px solid var(--color-control-border);
		border-radius: var(--radius-xs);
		background-color: var(--color-surface);
		cursor: pointer;
	}

	.checkbox:hover {
		border-color: var(--color-ink-3);
	}

	.checkbox:checked {
		border-color: var(--color-maroon);
		background-color: var(--color-maroon);
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 6.5 5 9l4.5-5.5' fill='none' stroke='%23ffffff' stroke-width='1.75' stroke-linecap='square'/%3E%3C/svg%3E");
		background-repeat: no-repeat;
		background-position: center;
		background-size: 12px 12px;
	}

	.check-title {
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		color: var(--color-ink);
	}

	.check-help {
		margin: 4px 0 0 24px;
	}

	.check-help + .check-help {
		margin-top: 2px;
	}

	.days-field {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.days-field legend {
		padding: 0;
	}

	.days {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 8px;
	}

	.day-toggle {
		width: 40px;
		height: 32px;
		padding: 0;
		border: 1px solid var(--color-control-border);
		border-radius: var(--radius-xs);
		background-color: var(--color-surface);
		color: var(--color-ink-2);
		font-family: var(--font-sans);
		font-size: var(--text-xs);
		line-height: 1;
		font-weight: 500;
		cursor: pointer;
	}

	.day-toggle:hover {
		background-color: var(--color-row-hover);
		color: var(--color-ink);
	}

	.day-toggle[aria-pressed='true'] {
		border-color: var(--color-maroon);
		background-color: var(--color-maroon-tint);
		color: var(--color-maroon);
	}

	.days-help {
		margin: 8px 0 0;
	}

	@media (max-width: 1023.98px) {
		.check-row {
			align-items: center;
			min-height: 44px;
		}

		.day-toggle {
			width: 44px;
			height: 44px;
			font-size: var(--text-sm);
		}
	}
</style>
