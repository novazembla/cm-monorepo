import { createContext, useContext } from "react";

export type ShareSubject = "Location" | "Event";

/** What the edit form needs to know when it runs for the holder of an edit link. */
export interface ShareMode {
  subject: ShareSubject;
  recordId: number;
  /** the current access token of the share session, or null */
  getToken: () => { token: string; expires: string } | null;
  /** renews the access token when it is close to its end; resolves when a request may be sent */
  ensureFresh: () => Promise<void>;
}

export const ShareModeContext = createContext<ShareMode | null>(null);

/** The share mode of the page, or null in the admin app. */
export const useShareMode = (): ShareMode | null =>
  useContext(ShareModeContext);

/** The user id of a share session: no account has it. */
export const SHARE_USER_ID = -1;
