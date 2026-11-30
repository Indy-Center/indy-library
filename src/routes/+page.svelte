<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { Button, Card, Heading, Icon, PageHeader } from '@indy-center/centerline-svelte';
	import { mdiLogin } from '@mdi/js';
	import { SECTIONS } from '$lib/nav';
	import { SILENT_LOGIN_HREF, loginHref } from '$lib/sign-in-links';

	let { data } = $props();

	const CHECKED_KEY = 'library_silent_sign_in';
	let checking = $state(false);

	// Once per tab: is this visitor already signed in to another Indy Center app?
	onMount(() => {
		if (data.member) return;
		try {
			if (sessionStorage.getItem(CHECKED_KEY)) return;
			sessionStorage.setItem(CHECKED_KEY, '1');
		} catch {
			// No storage, no check: the button still signs them in.
			return;
		}
		checking = true;
	});

	async function checked() {
		await invalidateAll();
		checking = false;
	}
</script>

<svelte:head>
	<title>Library | Indy Center</title>
</svelte:head>

{#if data.member}
	<PageHeader title="{data.member.name}, welcome to the Indy Library!">
		Courses and lesson plans for Indy Center's controllers.
	</PageHeader>
	<ul class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
		{#each SECTIONS as section (section.href)}
			<Card as="li" flush>
				<!-- The link fills the flush card, as on the course list. -->
				<a
					href={section.href}
					class="flex h-full flex-col items-center gap-4 p-8 text-center hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
				>
					<Icon path={section.icon} size={64} />
					<Heading level={2} look={3}>{section.label}</Heading>
				</a>
			</Card>
		{/each}
	</ul>
{:else}
	<PageHeader title="Welcome to the Indy Library!">
		Courses and lesson plans for Indy Center's controllers. Sign in with your VATSIM account to read
		them.
	</PageHeader>
	<Button href={loginHref(page.url.href)} size="lg" class="mt-8">
		<Icon path={mdiLogin} />
		Sign in with VATSIM
	</Button>
{/if}

{#if checking}
	<iframe src={SILENT_LOGIN_HREF} title="Checking sign-in" hidden onload={checked}></iframe>
{/if}
