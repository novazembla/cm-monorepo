/** The public path of the edit link page: `/share#<token>`. */
export const SHARE_PATH = "/share";

/**
 * Whether this page load is the edit link page. The share mode and the admin app are two apps in one
 * bundle: the path picked at load decides which one starts, and the admin app's tab-sharing stays
 * silent on this page, so a share page never takes part in an admin session.
 */
export const isShareEntry = (
  pathname: string | undefined = typeof window === "undefined"
    ? undefined
    : window.location.pathname
): boolean => pathname?.replace(/\/+$/, "") === SHARE_PATH;
