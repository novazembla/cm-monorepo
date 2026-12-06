import { gql } from "@apollo/client";

import type { ShareSubject } from "./ShareModeContext";

export interface ShareLinkData {
  id: number;
  subject: ShareSubject;
  recordId: number;
  note: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  lastSavedAt: string | null;
  createdBy: { id: number; firstName: string; lastName: string } | null;
}

export interface ShareLinkCreatedData {
  url: string;
  link: ShareLinkData;
}

export const shareLinksQueryGQL = gql`
  query shareLinks($subject: ShareSubject!, $id: Int!) {
    shareLinks(subject: $subject, id: $id) {
      id
      subject
      recordId
      note
      createdAt
      expiresAt
      lastUsedAt
      lastSavedAt
      createdBy {
        id
        firstName
        lastName
      }
    }
  }
`;

export const shareLinkCreateMutationGQL = gql`
  mutation shareLinkCreate(
    $subject: ShareSubject!
    $id: Int!
    $expiresAt: DateTime
    $note: String
  ) {
    shareLinkCreate(
      subject: $subject
      id: $id
      expiresAt: $expiresAt
      note: $note
    ) {
      url
      link {
        id
        subject
        recordId
        note
        createdAt
        expiresAt
        lastUsedAt
        lastSavedAt
        createdBy {
          id
          firstName
          lastName
        }
      }
    }
  }
`;

export const shareLinkReplaceMutationGQL = gql`
  mutation shareLinkReplace($id: Int!, $expiresAt: DateTime!) {
    shareLinkReplace(id: $id, expiresAt: $expiresAt) {
      url
      link {
        id
        subject
        recordId
        note
        createdAt
        expiresAt
        lastUsedAt
        lastSavedAt
        createdBy {
          id
          firstName
          lastName
        }
      }
    }
  }
`;

export const shareLinkRevokeMutationGQL = gql`
  mutation shareLinkRevoke($id: Int!) {
    shareLinkRevoke(id: $id) {
      result
    }
  }
`;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** The API accepts an expiry from one hour to 90 days ahead; the page keeps a margin for clock differences. */
export const SHARE_MIN_AHEAD_MS = 65 * MINUTE;
export const SHARE_MAX_AHEAD_MS = 90 * DAY - 5 * MINUTE;
export const SHARE_DEFAULT_DAYS = 14;

const pad = (n: number) => String(n).padStart(2, "0");

/** `yyyy-mm-dd` of a local day, the value of a date input. */
export const dayValue = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const endOfDay = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 23, 59, 59, 999);
};

/** The first and the last day a link can end on, as date input values. */
export const expiryDayRange = (now: Date = new Date()) => {
  const earliest = new Date(now.getTime() + SHARE_MIN_AHEAD_MS);
  const latest = new Date(now.getTime() + SHARE_MAX_AHEAD_MS);
  return { min: dayValue(earliest), max: dayValue(latest) };
};

/** A link ends at the end of the chosen day, held inside the range the API accepts. */
export const expiryOfDay = (value: string, now: Date = new Date()): Date => {
  const end = endOfDay(value).getTime();
  const earliest = now.getTime() + SHARE_MIN_AHEAD_MS;
  const latest = now.getTime() + SHARE_MAX_AHEAD_MS;
  return new Date(Math.min(Math.max(end, earliest), latest));
};

export const defaultExpiryDay = (now: Date = new Date()): string =>
  dayValue(new Date(now.getTime() + SHARE_DEFAULT_DAYS * DAY));
