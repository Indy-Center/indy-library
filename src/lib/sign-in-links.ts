/**
 * The library's own sign-in and sign-out routes. Client-safe, because the header renders them;
 * everything else about signing in is in $lib/server/identity.ts.
 */

/** `returnUrl` is absolute: `page.url.href` or `event.url.href`, which are right during SSR. */
export function loginHref(returnUrl: string): string {
	return `/login?return_url=${encodeURIComponent(returnUrl)}`;
}

/**
 * Signs in a reader identity already knows, showing nothing: for a hidden iframe. It ends on a
 * blank page of the library's own, signed in or not.
 */
export const SILENT_LOGIN_HREF = `${loginHref('/login/done')}&prompt=none`;

export const LOGOUT_HREF = '/logout';
