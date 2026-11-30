import { afterEach, describe, expect, it, vi } from 'vitest';
import { SILENT_LOGIN_HREF } from '$lib/sign-in-links';
import { IDENTITY_URL, cookieJar, fakeIdentity } from '$lib/testing/identity';
import { run } from '$lib/testing/library';
import { GET as logout } from '../logout/+server';
import { GET as login } from './+server';
import { GET as callback } from './callback/+server';
import { GET as done } from './done/+server';

/** Signing in and out through identity's OAuth flow, with identity faked over `fetch`. */

afterEach(() => {
	vi.unstubAllGlobals();
});

const LIBRARY = 'https://library.flyindycenter.com';
const DRAFT = `${LIBRARY}/courses/S-GC?version=draft`;

function request(
	href: string,
	cookies: Record<string, string> = {},
	answers: Parameters<typeof fakeIdentity>[0] = {}
) {
	const identity = fakeIdentity(answers);
	vi.stubGlobal('fetch', identity.fetch);
	const jar = cookieJar(cookies);
	const event = {
		url: new URL(href, LIBRARY),
		cookies: jar.cookies,
		platform: { env: { PUBLIC_IDENTITY_URL: IDENTITY_URL, IDENTITY_CLIENT_ID: 'indy-library' } }
	};
	return { event, identity, jar };
}

/** Where a route redirects to. Both routes and `redirect()` may throw or reject. */
async function redirectOf(route: (event: never) => unknown, event: unknown): Promise<string> {
	try {
		await run(route, event);
	} catch (thrown) {
		expect(thrown).toMatchObject({ status: 302 });
		return (thrown as { location: string }).location;
	}
	throw new Error('did not redirect');
}

/** The cookies a sign-in to `returnUrl` leaves in the browser, and the state identity echoes back. */
async function begun(returnUrl = DRAFT) {
	const { event, jar } = request(`/login?return_url=${encodeURIComponent(returnUrl)}`);
	const authorize = new URL(await redirectOf(login, event));
	const cookies = Object.fromEntries(jar.set.map(({ name, value }) => [name, value]));
	return { cookies, state: authorize.searchParams.get('state')!, jar };
}

describe('/login', () => {
	it('sends the browser to authorize with a state it keeps in a short-lived cookie', async () => {
		const { event, jar } = request(`/login?return_url=${encodeURIComponent(DRAFT)}`);
		const authorize = new URL(await redirectOf(login, event));

		expect(authorize.origin + authorize.pathname).toBe(
			'https://id.flyindycenter.com/oauth/authorize'
		);
		const state = authorize.searchParams.get('state');
		expect(Object.fromEntries(authorize.searchParams)).toEqual({
			response_type: 'code',
			client_id: 'indy-library',
			redirect_uri: 'https://library.flyindycenter.com/login/callback',
			state
		});
		expect(jar.set).toMatchObject([{ name: `library_login_${state}`, value: DRAFT }]);
		for (const { options } of jar.set) {
			expect(options).toMatchObject({ httpOnly: true, secure: true, sameSite: 'lax' });
			expect(options.maxAge).toBeGreaterThan(0);
			expect(options.maxAge).toBeLessThanOrEqual(15 * 60);
			expect(options.domain).toBeUndefined();
		}
	});

	it('uses a new state each time', async () => {
		expect((await begun()).state).not.toBe((await begun()).state);
	});

	it('works on localhost, without Secure cookies', async () => {
		const { event, jar } = request('http://localhost:5173/login');
		const authorize = new URL(await redirectOf(login, event));

		expect(authorize.searchParams.get('redirect_uri')).toBe('http://localhost:5173/login/callback');
		expect(jar.set.every((c) => c.options.secure === false)).toBe(true);
	});
});

describe('a silent sign-in', () => {
	const DONE = `${LIBRARY}/login/done`;

	/** The cookies and state a silent sign-in begins with, and what it asked identity. */
	async function begunSilently() {
		const { event, jar } = request(SILENT_LOGIN_HREF);
		const authorize = new URL(await redirectOf(login, event));
		const cookies = Object.fromEntries(jar.set.map(({ name, value }) => [name, value]));
		return { cookies, authorize, state: authorize.searchParams.get('state')! };
	}

	it('asks identity to show the reader nothing', async () => {
		const { authorize } = await begunSilently();

		expect(authorize.searchParams.get('prompt')).toBe('none');
	});

	it('signs in a reader identity knows, ending on the blank page', async () => {
		const { cookies, state } = await begunSilently();
		const { event, jar } = request(`/login/callback?code=abc&state=${state}`, cookies);

		expect(await redirectOf(callback, event)).toBe(DONE);
		expect(jar.set).toMatchObject([{ name: 'library_token', value: 'new-token' }]);
	});

	it('ends on the blank page, with no token, for a reader identity does not know', async () => {
		const { cookies, state } = await begunSilently();
		const { event, identity, jar } = request(
			`/login/callback?error=login_required&state=${state}`,
			cookies
		);

		expect(await redirectOf(callback, event)).toBe(DONE);
		expect(jar.set).toEqual([]);
		expect(jar.deleted).toEqual(Object.keys(cookies));
		expect(identity.requests).toEqual([]);
	});

	it('is a 400 for a login_required with another state', async () => {
		const { cookies } = await begunSilently();
		const { event } = request('/login/callback?error=login_required&state=other', cookies);

		await expect(async () => run(callback, event)).rejects.toMatchObject({ status: 400 });
	});

	it('ends on a page only the library may frame', async () => {
		const response = await run(done, {});

		expect(response.status).toBe(200);
		expect(response.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'self'");
	});
});

describe('/login/callback', () => {
	it('exchanges the code, keeps the token on this host and goes back to the page', async () => {
		const { cookies, state } = await begun();
		const { event, identity, jar } = request(`/login/callback?code=abc&state=${state}`, cookies);

		expect(await redirectOf(callback, event)).toBe(DRAFT);

		const [exchange, ...others] = identity.requests;
		expect(others).toEqual([]);
		expect(exchange).toMatchObject({
			url: 'https://id.flyindycenter.com/oauth/token',
			method: 'POST',
			// An unregistered client has no secret, and identity refuses one that presents it.
			authorization: null
		});
		expect(Object.fromEntries(new URLSearchParams(exchange.body))).toEqual({
			grant_type: 'authorization_code',
			code: 'abc',
			client_id: 'indy-library',
			redirect_uri: 'https://library.flyindycenter.com/login/callback'
		});

		const [token, ...rest] = jar.set;
		expect(rest).toEqual([]);
		expect(token).toMatchObject({
			name: 'library_token',
			value: 'new-token',
			options: { path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge: 3600 }
		});
		expect(token.options.domain).toBeUndefined();
		// The state is good for one sign-in.
		expect(jar.deleted.sort()).toEqual(Object.keys(cookies).sort());
	});

	it.each([
		['another host', 'https://example.com/courses'],
		['a protocol-relative host', '//example.com/courses'],
		['a backslashed host', '/\\example.com'],
		['another Indy Center host', 'https://training.flyindycenter.com/'],
		['another scheme', 'javascript:alert(1)'],
		['no URL at all', 'https://']
	])('goes to / when the return URL is %s', async (_, returnUrl) => {
		const { cookies, state } = await begun(returnUrl);
		const { event } = request(`/login/callback?code=abc&state=${state}`, cookies);

		expect(await redirectOf(callback, event)).toBe('https://library.flyindycenter.com/');
	});

	it('finishes two sign-ins begun at once, each on its own page', async () => {
		const first = await begun(`${LIBRARY}/first`);
		const second = await begun(`${LIBRARY}/second`);
		const { event, jar } = request(`/login/callback?code=abc&state=${first.state}`, {
			...first.cookies,
			...second.cookies
		});

		expect(await redirectOf(callback, event)).toBe(`${LIBRARY}/first`);
		expect(jar.deleted).toEqual(Object.keys(first.cookies));

		const { event: later } = request(
			`/login/callback?code=abc&state=${second.state}`,
			second.cookies
		);
		expect(await redirectOf(callback, later)).toBe(`${LIBRARY}/second`);
	});

	it('goes to / when the return URL cookie was changed to another host', async () => {
		const { cookies, state } = await begun();
		const changed = Object.fromEntries(
			Object.entries(cookies).map(([name, value]) => [
				name,
				value === DRAFT ? 'https://example.com/' : value
			])
		);
		const { event } = request(`/login/callback?code=abc&state=${state}`, changed);

		expect(await redirectOf(callback, event)).toBe('https://library.flyindycenter.com/');
	});

	it('stays on this host when the return path itself starts with two slashes', async () => {
		const { cookies, state } = await begun(`${LIBRARY}//example.com/`);
		const { event } = request(`/login/callback?code=abc&state=${state}`, cookies);

		expect(new URL(await redirectOf(callback, event), LIBRARY).origin).toBe(LIBRARY);
	});

	it.each([
		['no state', '/login/callback?code=abc'],
		['another state', '/login/callback?code=abc&state=other'],
		['an empty state', '/login/callback?code=abc&state='],
		['a state no cookie can be named by', '/login/callback?code=abc&state=%3B%20%0A']
	])('is a 400 with %s, and keeps no token', async (_, href) => {
		const { cookies } = await begun();
		const { event, identity, jar } = request(href, cookies);

		await expect(async () => run(callback, event)).rejects.toMatchObject({ status: 400 });
		expect(jar.set).toEqual([]);
		// The sign-in in progress can still finish.
		expect(jar.deleted).toEqual([]);
		expect(identity.requests).toEqual([]);
	});

	it('is a 400 in a browser that never began signing in', async () => {
		const { event, jar } = request('/login/callback?code=abc&state=other');

		await expect(async () => run(callback, event)).rejects.toMatchObject({ status: 400 });
		expect(jar.set).toEqual([]);
	});

	it('is a 400 with no code', async () => {
		const { cookies, state } = await begun();
		const { event } = request(`/login/callback?state=${state}`, cookies);

		await expect(async () => run(callback, event)).rejects.toMatchObject({ status: 400 });
	});

	it.each([
		['refuses the code', 400, 400],
		['fails', 503, 502],
		['is unreachable', 'down' as const, 502],
		['answers without a token', { token_type: 'Bearer' }, 502]
	])('keeps no token when identity %s', async (_, token, status) => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { cookies, state } = await begun();
		const { event, jar } = request(`/login/callback?code=abc&state=${state}`, cookies, { token });

		await expect(async () => run(callback, event)).rejects.toMatchObject({ status });
		expect(jar.set).toEqual([]);
		logged.mockRestore();
	});
});

describe('/logout', () => {
	it("clears the token and goes to identity's sign-out, with an absolute return URL", async () => {
		const { event, jar } = request('/logout', { library_token: 'token' });

		expect(await redirectOf(logout, event)).toBe(
			'https://id.flyindycenter.com/logout?return_url=https%3A%2F%2Flibrary.flyindycenter.com%2F'
		);
		expect(jar.deleted).toEqual(['library_token']);
	});
});
