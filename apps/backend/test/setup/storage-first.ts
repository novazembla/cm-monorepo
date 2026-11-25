/**
 * Browser setupFile, listed FIRST and without imports: empties the storage of the browser session before any app
 * module loads.
 *
 * Files that run one after another in the same browser session share its localStorage and cookies. The app's Redux
 * store singleton (`~/redux/store`) loads its state from localStorage when it is imported, and the browser setup file
 * (`./browser.ts`) imports it through its own imports, so a clear in that file runs too late: the store has already
 * taken over what the previous file left. A previous file can leave a saved login although it cleared before each test,
 * because the store saves itself 500 ms (debounced) after the last action, which can be after the file's last clear
 * (seen: `public/signup.browser.test.tsx` leaves the role user logged in, and `shell/auth-tokens.browser.test.tsx`
 * after it in the same session started logged in and never saw the login form).
 *
 * Setup files run in the order listed (`sequence.setupFiles` "list", the default) and the iframe of the previous file
 * is removed before this file's iframe loads, so nothing writes into the storage after this clear.
 */
localStorage.clear();
sessionStorage.clear();
document.cookie.split(";").forEach((c) => {
  const name = c.split("=")[0].trim();
  if (name)
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
});
