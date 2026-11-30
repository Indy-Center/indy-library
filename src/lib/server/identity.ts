import type { Cookies, RequestEvent } from '@sveltejs/kit';

/** A signed-in reader: the only claims the library reads from identity. */
export type Session = {
	/** VATSIM CID. */
	cid: string;
	/** Identity's name for them, or their CID when it has none. */
	name: string;
	/** `app:permission` strings, such as `training:admin`. */
	roles: string[];
	/** VATSIM's short controller and pilot rating codes; null when identity has none. */
	rating: string | null;
	pilotRating: string | null;
};

/** Identity's access token, in a cookie on the library's own host. */
const TOKEN_COOKIE = 'library_token';

/** How long identity may take to answer before it counts as down. */
const IDENTITY_TIMEOUT_MS = 5_000;

/** Identity's own URL: `PUBLIC_IDENTITY_URL`, or a locally-running identity when it is unset. */
export function identityUrl(platform: App.Platform | undefined, path: string): string {
	return `${platform?.env.PUBLIC_IDENTITY_URL || 'http://localhost:8787'}${path}`;
}

/**
 * Cookies are Secure except on http://localhost, where some browsers refuse Secure ones. None has
 * a domain, so only the library's own host is sent them.
 */
function cookieOptions(url: URL, path: string) {
	return { path, httpOnly: true, sameSite: 'lax', secure: url.hostname !== 'localhost' } as const;
}

/**
 * A sign-in in progress: a cookie named by the state identity echoes back, holding the page to go
 * back to. One each, so that signing in from two tabs at once works.
 */
const signInCookie = (state: string) => `library_login_${state}`;
const SIGN_IN_PATH = '/login';

/** How long a reader has to sign in at VATSIM; identity allows the same. */
const SIGN_IN_MAX_AGE_SECONDS = 10 * 60;

export function beginSignIn(event: RequestEvent, state: string, returnUrl: string): void {
	event.cookies.set(signInCookie(state), returnUrl, {
		...cookieOptions(event.url, SIGN_IN_PATH),
		maxAge: SIGN_IN_MAX_AGE_SECONDS
	});
}

/**
 * The page to go back to after the sign-in with this state, or null when this browser began none.
 * Clears it: each state is good for one callback.
 */
export function endSignIn(cookies: Cookies, state: string): string | null {
	const returnUrl = cookies.get(signInCookie(state));
	if (!returnUrl) return null;
	cookies.delete(signInCookie(state), { path: SIGN_IN_PATH });
	return returnUrl;
}

export function setToken(event: RequestEvent, token: string, maxAge: number | undefined): void {
	event.cookies.set(TOKEN_COOKIE, token, { ...cookieOptions(event.url, '/'), maxAge });
}

export function clearToken(cookies: Cookies): void {
	cookies.delete(TOKEN_COOKIE, { path: '/' });
}

/**
 * The library signs in as an unregistered first-party client, which identity allows on
 * `*.flyindycenter.com` and localhost: its id is a label, and it has no secret.
 */
function client(event: RequestEvent) {
	return {
		client_id: event.platform?.env.IDENTITY_CLIENT_ID || 'indy-library',
		redirect_uri: `${event.url.origin}/login/callback`
	};
}

/**
 * Where the browser goes to sign in. Identity sends it back to `/login/callback`. When `silent`,
 * it does so at once, with no code for a reader it does not already know.
 */
export function authorizeUrl(event: RequestEvent, state: string, silent: boolean): string {
	const query = new URLSearchParams({ response_type: 'code', ...client(event), state });
	if (silent) query.set('prompt', 'none');
	return identityUrl(event.platform, `/oauth/authorize?${query}`);
}

/** The access token for a sign-in's code, or null when identity refuses the code. */
export async function exchangeCode(
	event: RequestEvent,
	code: string
): Promise<{ token: string; maxAge: number | undefined } | null> {
	const response = await fetch(identityUrl(event.platform, '/oauth/token'), {
		method: 'POST',
		body: new URLSearchParams({ grant_type: 'authorization_code', code, ...client(event) }),
		signal: AbortSignal.timeout(IDENTITY_TIMEOUT_MS)
	});
	if (response.status === 400) return null;
	if (!response.ok) throw new Error(`/oauth/token answered ${response.status}`);
	const { access_token, expires_in } = (await response.json()) as Record<string, unknown>;
	if (typeof access_token !== 'string' || !access_token) {
		throw new Error('/oauth/token answered without a token');
	}
	return {
		token: access_token,
		maxAge: typeof expires_in === 'number' ? expires_in : undefined
	};
}

/**
 * `returnUrl` when it is one of the library's own, else the library's home page. Always absolute,
 * so that a path such as `//example.com` can never be read as another host.
 */
export function ownUrl(returnUrl: string | null | undefined, library: URL): string {
	const home = `${library.origin}/`;
	if (!returnUrl || !URL.canParse(returnUrl, library.origin)) return home;
	const url = new URL(returnUrl, library.origin);
	return url.origin === library.origin ? url.href : home;
}

/**
 * Who is signed in, asked of identity on every request so that a sign-out, a ban or a role change
 * counts at once. Null when there is no token, when identity refuses it (the cookie is cleared),
 * or when identity cannot answer (the cookie is kept, for when it can).
 */
export async function getSession(event: RequestEvent): Promise<Session | null> {
	const token = event.cookies.get(TOKEN_COOKIE);
	if (!token) return null;

	try {
		const response = await fetch(identityUrl(event.platform, '/oauth/userinfo'), {
			headers: { Authorization: `Bearer ${token}` },
			signal: AbortSignal.timeout(IDENTITY_TIMEOUT_MS)
		});
		if (response.status === 401) {
			clearToken(event.cookies);
			return null;
		}
		if (!response.ok) throw new Error(`/oauth/userinfo answered ${response.status}`);
		return toSession(await response.json());
	} catch (err) {
		console.error('[indy-library] identity could not say who is signed in', err);
		return null;
	}
}

function toSession(claims: Record<string, unknown>): Session {
	const { sub, name, roles, rating, pilot_rating } = claims;
	if (typeof sub !== 'string' || !sub || !Array.isArray(roles)) {
		throw new Error('/oauth/userinfo answered without sub or roles');
	}
	const text = (claim: unknown) => (typeof claim === 'string' && claim.trim()) || null;
	return {
		cid: sub,
		name: text(name) ?? sub,
		roles,
		rating: text(rating),
		pilotRating: text(pilot_rating)
	};
}
