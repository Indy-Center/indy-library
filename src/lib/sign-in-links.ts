/**
 * The library's own sign-in and sign-out routes. Client-safe, because the header renders them;
 * everything else about signing in is in $lib/server/identity.ts.
 */

/** `returnUrl` is absolute: `page.url.href` or `event.url.href`, which are right during SSR. */
export function loginHref(returnUrl: string): string {
	return `/login?return_url=${encodeURIComponent(returnUrl)}`;
}

export const LOGOUT_HREF = '/logout';
