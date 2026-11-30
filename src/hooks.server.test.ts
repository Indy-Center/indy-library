import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
// @ts-expect-error SvelteKit ships no types for its internal server module.
import { with_request_store } from '@sveltejs/kit/internal/server';
import { handle as chainedHandle } from './hooks.server';
import { AUTHOR_CID } from '$lib/testing/fixtures';
import { CLAIMS, IDENTITY_URL, cookieJar, fakeIdentity } from '$lib/testing/identity';
import { library, run } from '$lib/testing/library';
import { load as layoutLoad } from './routes/+layout.server';

beforeEach(() => {
	// A shell that exported PREVIEW must not change what these tests see.
	vi.stubEnv('PREVIEW', '');
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

/**
 * `handle` is a `sequence`, which SvelteKit runs inside a request store; run it in one with
 * tracing off, as the server does by default.
 */
const handle: typeof chainedHandle = (input) => {
	const event = Object.assign(input.event, {
		tracing: { enabled: false, root: {}, current: {} }
	});
	const state = {
		tracing: { record_span: ({ fn }: { fn: (span: object) => unknown }) => fn({}) }
	};
	return with_request_store({ event, state } as never, () => chainedHandle({ ...input, event }));
};

type Request = {
	cookies?: Record<string, string>;
	route?: string;
	identity?: Parameters<typeof fakeIdentity>[0];
};

function requestTo(href: string, opts: Request = {}) {
	const identity = fakeIdentity(opts.identity);
	vi.stubGlobal('fetch', identity.fetch);
	const jar = cookieJar(opts.cookies);
	const event = {
		url: new URL(href),
		route: { id: opts.route ?? '/courses' },
		cookies: jar.cookies,
		platform: {
			env: { PUBLIC_IDENTITY_URL: IDENTITY_URL, IDENTITY_CLIENT_ID: 'indy-library' }
		},
		locals: {}
	} as unknown as RequestEvent;
	return { event, identity, jar };
}

const HOME = 'https://library.flyindycenter.com/';
const DRAFT = 'https://library.flyindycenter.com/courses/S-GC/lesson-plans/lp-1?version=draft';
const toSignIn = {
	status: 302,
	location:
		'/login?return_url=https%3A%2F%2Flibrary.flyindycenter.com%2Fcourses%2FS-GC%2Flesson-plans%2Flp-1%3Fversion%3Ddraft'
};
const signedIn = { library_token: 'token' };
const ok = () => vi.fn(async () => new Response('ok'));

describe('handle', () => {
	it('sends a reader with no token to sign in, with an absolute return URL', async () => {
		const { event, identity } = requestTo(DRAFT);
		const resolve = ok();

		await expect(handle({ event, resolve })).rejects.toMatchObject(toSignIn);
		expect(resolve).not.toHaveBeenCalled();
		expect(identity.requests).toEqual([]);
	});

	it('sends a reader whose token identity refuses to sign in, and clears the token', async () => {
		const { event, jar } = requestTo(DRAFT, { cookies: signedIn, identity: { userinfo: 401 } });

		await expect(handle({ event, resolve: ok() })).rejects.toMatchObject(toSignIn);
		expect(jar.deleted).toEqual(['library_token']);
	});

	it.each([
		['is unreachable', 'down' as const],
		['answers with a server error', 503],
		['answers without a CID', { name: 'Nobody', roles: [] }]
	])('sends the reader to sign in but keeps the token when identity %s', async (_, userinfo) => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { event, jar } = requestTo(DRAFT, { cookies: signedIn, identity: { userinfo } });

		await expect(handle({ event, resolve: ok() })).rejects.toMatchObject(toSignIn);
		expect(jar.deleted).toEqual([]);
		expect(logged).toHaveBeenCalled();
		logged.mockRestore();
	});

	it('lets a signed-in reader through, with only the claims the library reads', async () => {
		const { event, identity } = requestTo(HOME, { cookies: signedIn });
		const resolve = ok();

		await handle({ event, resolve });

		expect(identity.requests).toMatchObject([
			{ url: 'https://id.flyindycenter.com/oauth/userinfo', authorization: 'Bearer token' }
		]);
		expect(resolve).toHaveBeenCalled();
		expect(event.locals.session).toEqual({
			cid: '1000002',
			name: 'Reader 1000002',
			roles: ['training:admin'],
			rating: 'S2',
			pilotRating: 'PPL'
		});
		expect(event.locals.cms).toBeDefined();
		expect(event.locals.teaching).toBeDefined();
	});

	it("gives the header the claims' name and ratings", async () => {
		const { event } = requestTo(HOME, { cookies: signedIn });
		await handle({ event, resolve: ok() });

		// The CMS is not what this is about, so the layout reads the fake one.
		const { cms } = library().event(null, '/').locals;
		const data = await run(layoutLoad, {
			locals: { ...event.locals, cms },
			cookies: cookieJar().cookies
		});

		expect(data.member).toEqual({
			name: 'Reader 1000002',
			cid: '1000002',
			rating: 'S2',
			pilotRating: 'PPL'
		});
	});

	it('names a reader identity has no name for by their CID, with no ratings it lacks', async () => {
		const { event } = requestTo(HOME, {
			cookies: signedIn,
			identity: { userinfo: { ...CLAIMS, name: ' ', rating: null, pilot_rating: null } }
		});

		await handle({ event, resolve: ok() });

		expect(event.locals.session).toEqual({
			cid: '1000002',
			name: '1000002',
			roles: ['training:admin'],
			rating: null,
			pilotRating: null
		});
	});

	it('asks identity on every request, so a role taken away is gone at once', async () => {
		const before = requestTo(HOME, { cookies: signedIn });
		await handle({ event: before.event, resolve: ok() });
		const after = requestTo(HOME, {
			cookies: signedIn,
			identity: { userinfo: { ...CLAIMS, roles: [] } }
		});
		await handle({ event: after.event, resolve: ok() });

		expect(before.event.locals.session?.roles).toEqual(['training:admin']);
		expect(after.event.locals.session?.roles).toEqual([]);
	});

	it.each(['/login', '/login/callback', '/login/done', '/logout'])(
		'lets a reader with no token reach %s',
		async (route) => {
			const { event } = requestTo(`https://library.flyindycenter.com${route}`, { route });
			const resolve = ok();

			await handle({ event, resolve });

			expect(resolve).toHaveBeenCalled();
		}
	);

	describe('on the welcome page', () => {
		it.each([
			['has no token', {}, 'down' as const, []],
			['has a token identity refuses', signedIn, 401, ['library_token']],
			['cannot be checked, as identity is down', signedIn, 'down' as const, []]
		])('lets a reader through signed out who %s', async (_, cookies, userinfo, deleted) => {
			const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
			const { event, jar } = requestTo(HOME, { route: '/', cookies, identity: { userinfo } });
			const resolve = ok();

			await handle({ event, resolve });

			expect(resolve).toHaveBeenCalled();
			expect(event.locals.session).toBeNull();
			expect(jar.deleted).toEqual(deleted);
			logged.mockRestore();
		});

		it('knows a reader who is signed in', async () => {
			const { event } = requestTo(HOME, { route: '/', cookies: signedIn });

			await handle({ event, resolve: ok() });

			expect(event.locals.session?.name).toBe('Reader 1000002');
		});
	});

	it('sends a reader with no token who asks for a page that does not exist to sign in', async () => {
		const { event } = requestTo('https://library.flyindycenter.com/nowhere');
		Object.assign(event.route, { id: null });

		await expect(handle({ event, resolve: ok() })).rejects.toMatchObject({ status: 302 });
	});

	it('lets a reader sign out while identity is down', async () => {
		const { event } = requestTo('https://library.flyindycenter.com/logout', {
			route: '/logout',
			cookies: signedIn,
			identity: { userinfo: 'down' }
		});
		const resolve = ok();

		await handle({ event, resolve });

		expect(resolve).toHaveBeenCalled();
	});
});

describe('handle, colour scheme and caching', () => {
	/** Renders `<html>` through whatever `transformPageChunk` the hooks chained onto `resolve`. */
	async function render(cookie?: string) {
		const { event } = requestTo(HOME, {
			cookies: { ...signedIn, ...(cookie ? { 'indy-color-scheme': cookie } : {}) }
		});
		let html = '';
		const response = await handle({
			event,
			resolve: async (_event, opts) => {
				html = opts?.transformPageChunk
					? ((await opts.transformPageChunk({
							html: '<!doctype html><html lang="en"><head></head></html>',
							done: true
						})) as string)
					: '';
				return new Response(html);
			}
		});
		return { html, response };
	}

	it('renders data-theme="light" for a reader whose cookie says light', async () => {
		expect((await render('light')).html).toContain('<html data-theme="light"');
	});

	it('renders data-theme="dark" for a reader with no cookie', async () => {
		expect((await render()).html).toContain('<html data-theme="dark"');
	});

	it('keeps pages out of shared caches', async () => {
		expect((await render()).response.headers.get('Cache-Control')).toBe('private');
	});
});

/** A request in the dev preview: no identity at all, and a cookie jar `handle` may write to. */
function previewRequestTo(href: string, jar: Record<string, string> = {}) {
	const set = vi.fn((name: string, value: string, _options: Record<string, unknown>) => {
		jar[name] = value;
	});
	const event = {
		url: new URL(href),
		cookies: { get: (name: string) => jar[name], set },
		platform: { env: {} },
		locals: {}
	} as unknown as RequestEvent;
	return { event, set, jar };
}

describe('handle, with PREVIEW=1', () => {
	beforeEach(() => {
		vi.stubEnv('PREVIEW', '1');
	});

	it('still sends a reader with no token to sign in outside `vite dev`', async () => {
		vi.stubEnv('DEV', false);
		const { event } = requestTo('https://library.flyindycenter.com/?as=admin');
		const resolve = vi.fn();

		await expect(handle({ event, resolve })).rejects.toMatchObject({ status: 302 });
		expect(resolve).not.toHaveBeenCalled();
	});

	describe('under `vite dev`', () => {
		beforeEach(() => {
			vi.stubEnv('DEV', true);
		});

		it('gives ?as=admin a Training Admin session, and remembers the pick in a cookie', async () => {
			const { event, set } = previewRequestTo('http://localhost:5173/?as=admin');
			const resolve = ok();

			await handle({ event, resolve });

			expect(resolve).toHaveBeenCalled();
			expect(event.locals.session?.roles).toContain('training:admin');
			expect(set).toHaveBeenCalledWith(
				'library_preview_as',
				'admin',
				expect.objectContaining({ path: '/' })
			);
			// A session cookie: it lasts the browser session.
			const options = set.mock.calls[0][2];
			expect(options.maxAge).toBeUndefined();
			expect(options.expires).toBeUndefined();
		});

		it('keeps the reader the cookie remembers, on a page without ?as=', async () => {
			const { event, set } = previewRequestTo('http://localhost:5173/courses/S-GC', {
				library_preview_as: 'author'
			});

			await handle({ event, resolve: ok() });

			expect(event.locals.session?.cid).toBe(AUTHOR_CID);
			expect(set).not.toHaveBeenCalled();
		});

		it('is the student with neither ?as= nor the cookie', async () => {
			const { event } = previewRequestTo('http://localhost:5173/');

			await handle({ event, resolve: ok() });

			expect(event.locals.session?.roles).toEqual([]);
			expect(await event.locals.teaching.coursesTaught(event.locals.session!.cid)).toEqual([]);
		});

		it('falls back to the student on an unknown ?as=, naming the readers there are', async () => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const { event, jar } = previewRequestTo('http://localhost:5173/?as=nobody');

			await handle({ event, resolve: ok() });

			expect(event.locals.session?.roles).toEqual([]);
			expect(jar.library_preview_as).toBe('student');
			expect(warn).toHaveBeenCalledWith(expect.stringContaining('student, teacher, author, admin'));
			warn.mockRestore();
		});

		it('gives the teacher S-GC to teach, and the CMS the fixtures', async () => {
			const { event } = previewRequestTo('http://localhost:5173/?as=teacher');

			await handle({ event, resolve: ok() });

			const cid = event.locals.session!.cid;
			expect(await event.locals.teaching.coursesTaught(cid)).toEqual(['S-GC']);
			const { courses } = await event.locals.cms.courseList();
			expect(courses.map((c) => c.code)).toEqual(['S-GC', 'A-LC', 'X-NEW']);
		});

		it('gives ?as=rated VATSIM controller and pilot ratings', async () => {
			const { event } = previewRequestTo('http://localhost:5173/?as=rated');

			await handle({ event, resolve: ok() });

			expect(event.locals.session).toMatchObject({ rating: 'C1', pilotRating: 'PPL' });
		});

		it('adds the preview-only cases to what the CMS serves', async () => {
			const { event } = previewRequestTo('http://localhost:5173/');

			await handle({ event, resolve: ok() });

			const cases = await event.locals.cms.courseVersion('P-CASES', 'current');
			expect(cases!.modules[0].lessonPlans[0].bodyHtml).toContain('<img');
		});
	});

	it('is imported by no test and by nothing but the preview, so the Worker build omits it', () => {
		const sources = import.meta.glob<string>('/src/**/*.{ts,svelte}', {
			query: '?raw',
			eager: true,
			import: 'default'
		});
		const importers = Object.entries(sources)
			.filter(([, source]) => /from\s+['"][^'"]*preview-fixtures['"]/.test(source))
			.map(([path]) => path);
		expect(importers).toEqual(['/src/lib/testing/preview.ts']);
	});
});
