export const IDENTITY_URL = 'https://id.flyindycenter.com';

/** A reader with every rating, as identity's `/oauth/userinfo` describes them. */
export const CLAIMS = {
	sub: '1000002',
	name: 'Reader 1000002',
	given_name: 'Reader',
	family_name: '1000002',
	preferred_name: null,
	pronouns: null,
	rating: 'S2',
	pilot_rating: 'PPL',
	division: 'USA',
	region: 'AMAS',
	subdivision: 'ZID',
	roles: ['training:admin'],
	operating_initials: null,
	discord_id: null,
	teamspeak_uid: null,
	active: true,
	email: 'reader@example.com',
	active_session: null,
	active_flight_plan: null
};

/** A JSON body to answer with, a status to fail with, or no answer at all. */
type Reply = Record<string, unknown> | number | 'down';

function answer(reply: Reply): Response {
	if (reply === 'down') throw new TypeError('fetch failed');
	if (typeof reply === 'number') return Response.json({ error: 'failed' }, { status: reply });
	return Response.json(reply);
}

/**
 * A stand-in for identity over `fetch`: the two endpoints the library calls itself (the browser
 * goes to the others). Records every request.
 */
export function fakeIdentity(opts: { userinfo?: Reply; token?: Reply } = {}) {
	const requests: { url: string; method: string; authorization: string | null; body: string }[] =
		[];

	const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = String(input);
		requests.push({
			url,
			method: init?.method ?? 'GET',
			authorization: new Headers(init?.headers).get('Authorization'),
			body: String(init?.body ?? '')
		});
		if (url === `${IDENTITY_URL}/oauth/userinfo`) return answer(opts.userinfo ?? CLAIMS);
		if (url === `${IDENTITY_URL}/oauth/token`) {
			return answer(
				opts.token ?? { access_token: 'new-token', token_type: 'Bearer', expires_in: 3600 }
			);
		}
		throw new Error(`unexpected request to ${url}`);
	}) as typeof globalThis.fetch;

	return { fetch, requests };
}

/** The cookies a browser sent, recording what the response sets and deletes. */
export function cookieJar(sent: Record<string, string> = {}) {
	const jar = new Map(Object.entries(sent));
	const set: { name: string; value: string; options: Record<string, unknown> }[] = [];
	const deleted: string[] = [];
	return {
		set,
		deleted,
		cookies: {
			get: (name: string) => jar.get(name),
			set(name: string, value: string, options: Record<string, unknown>) {
				jar.set(name, value);
				set.push({ name, value, options });
			},
			delete(name: string) {
				jar.delete(name);
				deleted.push(name);
			}
		}
	};
}
