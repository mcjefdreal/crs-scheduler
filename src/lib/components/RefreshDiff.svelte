<script lang="ts">
	import Dialog from './Dialog.svelte';

	interface SectionInfo {
		crn: number;
		code: string;
		courseName: string;
	}

	interface ChangedSection extends SectionInfo {
		slotsLeft: number;
		oldSlotsLeft: number;
		capacity: number;
		oldCapacity: number;
	}

	interface Props {
		added: SectionInfo[];
		removed: SectionInfo[];
		changed: ChangedSection[];
		enrolledCrns?: number[];
		onclose: () => void;
	}

	let { added, removed, changed, enrolledCrns = [], onclose }: Props = $props();

	const uid = $props.id();

	const enrolledSet = $derived(new Set(enrolledCrns));

	const total = $derived(added.length + removed.length + changed.length);

	const summary = $derived.by(() => {
		const parts: string[] = [];
		if (added.length > 0) parts.push(`${added.length} added`);
		if (removed.length > 0) parts.push(`${removed.length} removed`);
		if (changed.length > 0) parts.push(`${changed.length} changed`);
		return parts.join(' · ');
	});
</script>

{#snippet entryRow(item: SectionInfo, glyph: string, stateLabel: string)}
	<li class="row">
		<span class="glyph" aria-hidden="true">{glyph}</span>
		<span class="entry">
			<span class="entry-head">
				<span class="code">{item.code}</span>
				<span class="crn">Class Code {item.crn}</span>
				{#if enrolledSet.has(item.crn)}
					<span class="tag enrolled-tag">Enrolled</span>
				{/if}
			</span>
			<span class="course">{item.courseName}</span>
		</span>
		<span class="state">{stateLabel}</span>
	</li>
{/snippet}

<Dialog open title="Refresh results" size="lg" {onclose}>
	<div class="diff">
		{#if total === 0}
			<p class="empty">No changes</p>
		{:else}
			<p class="summary">{summary}</p>

			{#if added.length > 0}
				<section class="group" aria-labelledby={`${uid}-added`}>
					<h3 class="group-heading" id={`${uid}-added`}>
						Added <span class="group-count">{added.length}</span>
					</h3>
					<ul class="rows">
						{#each added as item (item.crn)}
							{@render entryRow(item, '+', 'Added')}
						{/each}
					</ul>
				</section>
			{/if}

			{#if removed.length > 0}
				<section class="group" aria-labelledby={`${uid}-removed`}>
					<h3 class="group-heading" id={`${uid}-removed`}>
						Removed <span class="group-count">{removed.length}</span>
					</h3>
					<ul class="rows">
						{#each removed as item (item.crn)}
							{@render entryRow(item, '−', 'Removed')}
						{/each}
					</ul>
				</section>
			{/if}

			{#if changed.length > 0}
				<section class="group" aria-labelledby={`${uid}-changed`}>
					<h3 class="group-heading" id={`${uid}-changed`}>
						Changed <span class="group-count">{changed.length}</span>
					</h3>
					<ul class="rows">
						{#each changed as item (item.crn)}
							<li class="row">
								<span class="glyph" aria-hidden="true"></span>
								<span class="entry">
									<span class="entry-head">
										<span class="code">{item.code}</span>
										<span class="crn">Class Code {item.crn}</span>
										{#if enrolledSet.has(item.crn)}
											<span class="tag enrolled-tag">Enrolled</span>
										{/if}
									</span>
									<span class="course">{item.courseName}</span>
								</span>
								<span class="state slots"
									>{item.oldSlotsLeft}/{item.oldCapacity} → {item.slotsLeft}/{item.capacity}</span
								>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}
	</div>

	{#snippet footer()}
		<button type="button" class="btn btn-secondary" onclick={onclose}>Close</button>
	{/snippet}
</Dialog>

<style>
	.diff {
		display: flex;
		flex-direction: column;
		gap: 24px;
	}

	.summary {
		margin: 0;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		font-weight: 500;
		color: var(--color-ink-3);
	}

	.empty {
		margin: 0;
		padding: 8px 0;
		color: var(--color-ink-3);
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
	}

	.group {
		min-width: 0;
	}

	.group-heading {
		display: flex;
		align-items: baseline;
		gap: 8px;
		margin: 0;
		padding: 0 0 8px;
		border-bottom: 1px solid var(--color-rule-strong);
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
		color: var(--color-ink);
	}

	.group-count {
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		font-weight: 500;
		color: var(--color-ink-3);
	}

	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.row {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr) auto;
		gap: 12px;
		align-items: baseline;
		padding: 10px 0;
		border-bottom: 1px solid var(--color-rule);
	}

	.glyph {
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
		color: var(--color-ink-3);
		text-align: center;
	}

	.entry {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.entry-head {
		display: flex;
		align-items: baseline;
		gap: 10px;
		min-width: 0;
	}

	.code {
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
		color: var(--color-ink);
	}

	.crn {
		font-size: var(--text-2xs);
		line-height: var(--text-2xs--line-height);
		color: var(--color-ink-3);
		white-space: nowrap;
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

	.course {
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		color: var(--color-ink-2);
	}

	.state {
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-3);
		white-space: nowrap;
	}

	.slots {
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-2);
	}
</style>
