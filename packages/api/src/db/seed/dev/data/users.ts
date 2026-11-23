/**
 * Users of the dev seed. Password = role name (convention of the earlier dev seed).
 * Feature users show one account state each; the rest are realistic team members and contributors.
 */
export type Role = "administrator" | "editor" | "contributor" | "user";

export type UserSpec = {
  key: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  /** default: the role name */
  password?: string;
  emailVerified?: boolean;
  acceptedTerms?: boolean;
  userBanned?: boolean;
  ownsEventImports?: boolean;
  ownsContentOnDelete?: boolean;
  ownsSubmittedSuggestions?: boolean;
  /** profile image from the photo set */
  profilePhoto?: number;
};

const ok = { emailVerified: true, acceptedTerms: true };

export const USERS: UserSpec[] = [
  // one per role (the logins everyone uses)
  {
    key: "administrator",
    email: "administrator@user.com",
    firstName: "Ada",
    lastName: "Administrator",
    role: "administrator",
    ...ok,
  },
  {
    key: "editor",
    email: "editor@user.com",
    firstName: "Edith",
    lastName: "Editor",
    role: "editor",
    ...ok,
  },
  {
    key: "contributor",
    email: "contributor@user.com",
    firstName: "Conrad",
    lastName: "Contributor",
    role: "contributor",
    ...ok,
  },
  {
    key: "user",
    email: "user@user.com",
    firstName: "Uma",
    lastName: "User",
    role: "user",
    ...ok,
  },

  // feature users: the last name says what the account shows
  {
    key: "banned",
    email: "banned@user.com",
    firstName: "User:",
    lastName: "banned",
    role: "contributor",
    password: "contributor",
    ...ok,
    userBanned: true,
  },
  {
    key: "unverified",
    email: "unverified@user.com",
    firstName: "User:",
    lastName: "email not verified",
    role: "contributor",
    acceptedTerms: true,
    emailVerified: false,
  },
  {
    key: "noTerms",
    email: "no-terms@user.com",
    firstName: "User:",
    lastName: "terms not accepted",
    role: "user",
    emailVerified: true,
    acceptedTerms: false,
  },
  {
    key: "ownsImports",
    email: "owns-imports@user.com",
    firstName: "User:",
    lastName: "owns event imports",
    role: "editor",
    ...ok,
    ownsEventImports: true,
  },
  {
    key: "ownsContent",
    email: "owns-content@user.com",
    firstName: "User:",
    lastName: "owns content on delete",
    role: "editor",
    ...ok,
    ownsContentOnDelete: true,
  },
  {
    key: "ownsSuggestions",
    email: "owns-suggestions@user.com",
    firstName: "User:",
    lastName: "owns submitted suggestions",
    role: "editor",
    ...ok,
    ownsSubmittedSuggestions: true,
  },
  {
    key: "withAvatar",
    email: "with-avatar@user.com",
    firstName: "User:",
    lastName: "profile image",
    role: "editor",
    ...ok,
    profilePhoto: 30,
  },
  {
    key: "secondAdmin",
    email: "administrator2@user.com",
    firstName: "User:",
    lastName: "second administrator",
    role: "administrator",
    ...ok,
  },

  // realistic team members and contributors (volume for the user list: 2 pages of 30)
  {
    key: "u13",
    email: "j.becker@kulturring.example.org",
    firstName: "Jana",
    lastName: "Becker",
    role: "editor",
    ...ok,
  },
  {
    key: "u14",
    email: "m.oezdemir@kiezkultur.example.org",
    firstName: "Mehmet",
    lastName: "Özdemir",
    role: "editor",
    ...ok,
  },
  {
    key: "u15",
    email: "s.nguyen@example.org",
    firstName: "Sophie",
    lastName: "Nguyen",
    role: "contributor",
    ...ok,
  },
  {
    key: "u16",
    email: "k.wojcik@example.org",
    firstName: "Katarzyna",
    lastName: "Wójcik",
    role: "contributor",
    ...ok,
  },
  {
    key: "u17",
    email: "t.schulze@example.org",
    firstName: "Thomas",
    lastName: "Schulze",
    role: "contributor",
    ...ok,
  },
  {
    key: "u18",
    email: "l.hoffmann@example.org",
    firstName: "Lena",
    lastName: "Hoffmann",
    role: "user",
    ...ok,
  },
  {
    key: "u19",
    email: "a.petrova@example.org",
    firstName: "Anastasia",
    lastName: "Petrova",
    role: "contributor",
    ...ok,
  },
  {
    key: "u20",
    email: "f.weiss@example.org",
    firstName: "Fritz",
    lastName: "Weiß",
    role: "user",
    ...ok,
  },
  {
    key: "u21",
    email: "galerie@weitling.example.org",
    firstName: "Galerie",
    lastName: "Weitling",
    role: "contributor",
    ...ok,
  },
  {
    key: "u22",
    email: "info@chor-lichtenberg.example.org",
    firstName: "Chor",
    lastName: "Lichtenberg",
    role: "contributor",
    ...ok,
  },
  {
    key: "u23",
    email: "r.mueller@example.org",
    firstName: "Renate",
    lastName: "Müller",
    role: "user",
    ...ok,
  },
  {
    key: "u24",
    email: "d.kaya@example.org",
    firstName: "Deniz",
    lastName: "Kaya",
    role: "contributor",
    ...ok,
  },
  {
    key: "u25",
    email: "p.lange@example.org",
    firstName: "Paul",
    lastName: "Lange",
    role: "user",
    ...ok,
  },
  {
    key: "u26",
    email: "h.tran@example.org",
    firstName: "Hoa",
    lastName: "Tran",
    role: "contributor",
    ...ok,
  },
  {
    key: "u27",
    email: "c.richter@example.org",
    firstName: "Claudia",
    lastName: "Richter",
    role: "editor",
    ...ok,
  },
  {
    key: "u28",
    email: "b.schmidt@example.org",
    firstName: "Benjamin",
    lastName: "Schmidt",
    role: "user",
    ...ok,
  },
  {
    key: "u29",
    email: "e.jankowski@example.org",
    firstName: "Ewa",
    lastName: "Jankowski",
    role: "contributor",
    ...ok,
  },
  {
    key: "u30",
    email: "o.krueger@example.org",
    firstName: "Ole",
    lastName: "Krüger",
    role: "user",
    emailVerified: false,
    acceptedTerms: true,
  },
  {
    key: "u31",
    email: "n.ivanova@example.org",
    firstName: "Natalia",
    lastName: "Ivanova",
    role: "contributor",
    ...ok,
  },
  {
    key: "u32",
    email: "m.fischer@example.org",
    firstName: "Marie",
    lastName: "Fischer",
    role: "user",
    ...ok,
  },
  {
    key: "u33",
    email: "y.haddad@example.org",
    firstName: "Yusuf",
    lastName: "Haddad",
    role: "contributor",
    ...ok,
  },
  {
    key: "u34",
    email: "g.wolf@example.org",
    firstName: "Greta",
    lastName: "Wolf",
    role: "user",
    ...ok,
  },
  {
    key: "u35",
    email: "kontakt@stiftung-kiezkultur.example.org",
    firstName: "Stiftung",
    lastName: "Kiezkultur",
    role: "contributor",
    ...ok,
  },
];
