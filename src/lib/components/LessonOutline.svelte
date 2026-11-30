<!-- A lesson plan's outline (decisions 0077, 0078), in the tasks' two columns: each top-level item's
     number in the first, the item in the second, and deeper items as nested bulleted lists under
     it. It does not fold. -->
<script lang="ts">
	import { Badge, Link, Panel } from '@indy-center/centerline-svelte';
	import TeacherNotes from '$lib/components/TeacherNotes.svelte';
	import type { OutlineResource, ShownOutlineItem } from '$lib/outline';

	let { items, class: className }: { items: ShownOutlineItem[]; class?: string } = $props();
</script>

{#snippet resourceList(resources: OutlineResource[])}
	<ul class="flex min-w-0 flex-col gap-1 text-sm">
		{#each resources as resource (resource.id)}
			<li class="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 [overflow-wrap:anywhere]">
				<Link href={resource.url} target="_blank" rel="noopener noreferrer">{resource.title}</Link>
				{#if resource.teacherOnly}<Badge size="sm" variant="yellow">Teachers only</Badge>{/if}
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet nested(children: ShownOutlineItem[])}
	<ul class="list-disc pl-5">
		{#each children as item (item.id)}
			<li class="mt-2">
				<span class="font-medium text-foreground">{item.title}</span>
				{#if item.body.trim()}<p class="mt-1 whitespace-pre-line">{item.body}</p>{/if}
				{#if item.resources.length > 0}
					<div class="mt-1">{@render resourceList(item.resources)}</div>
				{/if}
				{#if item.teacherNote}
					<div class="mt-2"><TeacherNotes notes={item.teacherNote} label="Teacher note" /></div>
				{/if}
				{#if item.items.length > 0}{@render nested(item.items)}{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<Panel title="Lesson outline" level={2} flush class={className}>
	<ol class="divide-y divide-border">
		{#each items as item, i (item.id)}
			<li class="cols py-4">
				<span class="num">{i + 1}</span>
				<div class="min-w-0">
					<span class="font-semibold text-foreground">{item.title}</span>
					{#if item.body.trim()}<p class="mt-1 whitespace-pre-line">{item.body}</p>{/if}
				</div>
				{#if item.resources.length > 0}
					<span class="label">See</span>
					{@render resourceList(item.resources)}
				{/if}
				{#if item.teacherNote}
					<div class="col-start-2">
						<TeacherNotes notes={item.teacherNote} label="Teacher note" />
					</div>
				{/if}
				{#if item.items.length > 0}
					<div class="col-start-2 min-w-0">{@render nested(item.items)}</div>
				{/if}
			</li>
		{/each}
	</ol>
</Panel>

<style>
	/* The task list's columns, so the numbers line up with the tasks' below. */
	.cols {
		display: grid;
		grid-template-columns: 5.5rem minmax(0, 1fr);
		column-gap: 1.25rem;
		row-gap: 0.5rem;
		padding-inline: 1rem;
	}
	@media (min-width: 40rem) {
		.cols {
			padding-inline: 1.5rem;
		}
	}
	.num,
	.label {
		text-align: right;
		color: var(--color-muted-foreground);
	}
	.num {
		font-family: var(--font-mono);
		font-size: 0.875rem;
	}
	.label {
		padding-top: 0.2rem;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
	}
</style>
