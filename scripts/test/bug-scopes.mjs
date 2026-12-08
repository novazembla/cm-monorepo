/**
 * bug-scopes – named sets of bug entries for `check-bugs --scope <name>` and
 * `run-suite --bugs --scope <name>` (one data module; the scripts need no change
 * when a round, WP or module is added – add an entry here).
 *
 * A scope is any combination of (an entry is in scope if it matches ANY of them):
 *   ids:      explicit heading IDs, e.g. ["S4", "KB-1", "SEC-9"]
 *   ranges:   "<PREFIX>-<from>..<to>" strings, e.g. "KB-301..319", "SEC-301..319"
 *             (numeric, inclusive; matches only IDs with that prefix and number range)
 *   patterns: RegExp objects tested against the ID, e.g. /^BD-\d+$/
 *   modules:  module names (plan §3.5) matched against the entry's **Module:** bullet
 *   exclude:  IDs removed from the scope after matching
 *
 * `--wp WPn` is a short alias for `<CURRENT_ROUND>-wpN` (now event-end-wpN, round `event-end`; it
 * stays after the round until the next round changes it).
 * SEC entries (docs/known-security-issues.md) are in a scope if their own ID matches
 * or if a bug entry in the scope references them ("see SEC-n").
 */

/** The round `--wp WPn` refers to. Change this one constant when a new round starts. */
export const CURRENT_ROUND = "event-end";

/** Module names of plan §3.5 (used in **Module:** bullets). */
export const MODULES = [
  "events",
  "locations",
  "tours",
  "pages",
  "users",
  "taxonomies",
  "settings",
  "homepage",
  "import-export",
  "images-files",
  "suggestions",
  "search-geojson",
  "scripts-jobs",
  "admin-app",
];

/**
 * New-bug ID block of a WP: KB-n01…n19 and SEC-n01…n19 (round two: n = WP number; locations round:
 * n = 90 + WP number; tours round: n = 100 + WP number, e.g. KB-10101…10119; round `users`:
 * n = 106 + WP number, e.g. KB-10701…10719 for WP1; round `admin`: n = 114 + WP number; round `api`:
 * n = 123 + WP number, e.g. KB-12401…12419 for WP1; WP17b uses n = 154; round `chakra`: n = 158 + WP number; round `admin-deps`: n = 170 + WP number,
 * WP-V 179, WP9 180, WP10 181, the parallel WP0b agents 2 and 3 use 182 and 183; round `build-tools`: WP0 186, WP1 187;
 * round `api-deps`: WP0 192, WP1 193, WP2 194, WP3 195, WP4 196;
 * round `fast-track`: n = 200 + WP number, e.g. KB-20101…20119 for WP1;
 * round `dead-code`: WP0 210, WP1 211;
 * round `graphql-17`: WP0 212, WP1 213, WP2 214, WP4 216, WP5 217; round `joint-1`: WP0..WP3 220..223; round `event-place`: WP0..WP5 224..229; round `admin-lists`: WP0..WP8 230..238; round `lint-recommended`: WP1 239; round `event-end`: WP0..WP2 240..242).
 */
const block = (n) => [`KB-${n}01..${n}19`, `SEC-${n}01..${n}19`];

export const SCOPES = {
  /* ---- round one (test plan §7, WP split by ID family; UI-1 was tested by WP6 and WP7) ---- */
  "r1-wp1": { patterns: [/^EV-\d+$/] },
  "r1-wp2": { patterns: [/^IO-\d+$/] },
  "r1-wp3": { patterns: [/^BD-\d+$/] },
  "r1-wp4": { patterns: [/^CSV-\d+$/] },
  "r1-wp5": { patterns: [/^XLS-\d+$/] },
  "r1-wp6": {
    ids: [
      "UI-1",
      "UI-2",
      "UI-3",
      "UI-4",
      "UI-5",
      "UI-7",
      "UI-9",
      "UI-10",
      "UI-11",
      "UI-12",
      "UI-13",
    ],
  },
  "r1-wp7": { ids: ["UI-1", "UI-6", "UI-8", "UI-20", "UI-21", "UI-22"] },

  /* ---- round two (plan appendix A and C under tag round/two) ---- */
  "r2-wp1": {
    ids: [
      "S4",
      "S5",
      "S6",
      "S9",
      "S13",
      "S16",
      "S17",
      "S18",
      "F34",
      "F39",
      "KB-1",
    ],
    ranges: block(1),
  },
  "r2-wp2": {
    ids: ["S1", "S2", "S3", "S7", "S11", "D2", "F37", "F4", "F26"],
    ranges: block(2),
  },
  "r2-wp3": {
    ids: [
      "D5",
      "D7",
      "F28",
      "S10",
      "D11",
      "D13",
      "F8",
      "F29",
      "F30",
      "F31",
      "F33",
      "F35",
      "F38",
      "F41",
      "F42",
      "KB-2",
      "F36",
    ],
    ranges: block(3),
  },
  // CSV-6 (Q9) and XLS-1 (Q15) are round-one entries that WP4 extends (Appendix C); F19 is decided as intended (§4.2)
  "r2-wp4": {
    ids: [
      "S15",
      "D4",
      "D12",
      "D14",
      "F18",
      "KB-4",
      "F23",
      "F24",
      "CSV-6",
      "XLS-1",
    ],
    ranges: block(4),
    exclude: ["F19"],
  },
  "r2-wp5": {
    ids: [
      "D3",
      "F5",
      "F6",
      "F7",
      "F10",
      "F20",
      "F21",
      "F22",
      "F25",
      "F27",
      "F40",
    ],
    ranges: block(5),
  },
  "r2-wp6": {
    ids: ["A5", "A8", "A9", "A10", "A11", "KB-3", "KB-5"],
    ranges: block(6),
  },
  "r2-wp7": { ids: ["F43", "F44", "KB-6", "F9"], ranges: block(7) },

  /* ---- locations round (plan appendix H under tag round/locations) ---- */
  // KB-9101/KB-9102 (WP1) and KB-9501 (WP5) are proven by WP6/WP7 tests too, but stay out of
  // loc-wp6/loc-wp7: they are checked together with --only once both sides are done
  "loc-wp0": { ranges: block(90) },
  "loc-wp1": {
    ids: ["EV-2", "D7", "KB-305", "KB-307", "KB-308", "KB-801", "KB-802"],
    ranges: block(91),
  },
  "loc-wp2": { ids: ["IO-4"], ranges: block(92) },
  "loc-wp3": { ids: ["KB-806", "KB-807", "KB-811"], ranges: block(93) },
  "loc-wp4": {
    ids: ["KB-808", "KB-809", "KB-810", "XLS-6"],
    ranges: block(94),
  },
  "loc-wp5": { ids: ["UI-4", "UI-6", "UI-9", "A8"], ranges: block(95) },
  "loc-wp6": { ranges: block(96) },
  "loc-wp7": { ids: ["D3", "KB-814"], ranges: block(97) },

  /* ---- tours round (plan appendix G under tag round/tours) ---- */
  "tours-wp0": { ranges: block(100) },
  "tours-wp1": { ids: ["EV-2", "D7"], ranges: block(101) },
  "tours-wp2": { ids: ["KB-812", "KB-813", "KB-802"], ranges: block(102) },
  "tours-wp3": { ranges: block(103) },
  "tours-wp4": { ids: ["A8", "UI-22"], ranges: block(104) },
  "tours-wp5": { ranges: block(105) },

  /* ---- users round (plan appendix H under tag round/users) ---- */
  // WP6 writes KB-11001 and KB-11002 (WP4's entries) only if WP4 has no session mode: their IDs are listed here
  // KB-11004 (WP4's ID) is written by WP6 in e2e: browser mode cannot reload the store (decision U-D5)
  "users-wp0": { ranges: block(106) },
  "users-wp1": { ranges: block(107) },
  "users-wp2": { ranges: block(108) },
  "users-wp3": { ranges: block(109) },
  "users-wp4": { ranges: block(110) },
  "users-wp5": { ranges: block(111) },
  "users-wp6": {
    ids: ["KB-11001", "KB-11002", "KB-11004"],
    ranges: block(112),
  },
  /* owner answers to work/users-open-points.md (U-D7): spare block, plus the KB-10705 logout case */
  "users-followup": { ids: ["KB-10705"], ranges: block(113) },

  /* ---- admin round (plan appendix J under tag round/admin) ---- */
  // WP1 adds the settings copy's proof under KB-10412
  "admin-wp0": { ranges: block(114) },
  "admin-wp1": { ids: ["KB-10412"], ranges: block(115) },
  "admin-wp2": { ranges: block(116) },
  "admin-wp3": { ranges: block(117) },
  "admin-wp4": { ranges: block(118) },
  "admin-wp5": { ranges: block(119) },
  "admin-wp6": { ranges: block(120) },
  "admin-wp7": { ranges: block(121) },
  "admin-wp8": { ranges: block(122) },

  /* ---- round api (plan appendix A under tag round/api) ---- */
  // WP0c records any new bug found in the WP0a block (WP0a sets up the harness checks, WP0c the helpers and seams)
  "api-wp0a": { ranges: block(123) },
  "api-wp0c": { ranges: block(123) },
  "api-wp1": {
    ids: ["S5", "F36", "KB-2"],
    ranges: block(124),
  },
  "api-wp2": { ranges: block(125) },
  "api-wp3": { ranges: block(126) },
  "api-wp4": { ranges: block(127) },
  "api-wp5": { ranges: block(128) },
  "api-wp6": {
    ids: [
      "KB-11002",
      "F34",
      "S4",
      "S17",
      "F39",
      "KB-1",
      "KB-103",
      "KB-10807",
      "KB-10703",
      "KB-10705",
      "F42",
      "F31",
      "KB-10455",
      "KB-11301",
      "KB-11302",
      "KB-11304",
    ],
    ranges: block(129),
  },
  "api-wp7": {
    ids: ["EV-5", "EV-6", "EV-8", "EV-7"],
    ranges: block(130),
  },
  "api-wp8": {
    ids: [
      "KB-306",
      "KB-307",
      "KB-308",
      "KB-9103",
      "KB-309",
      "KB-310",
      "KB-311",
      "KB-10101",
      "KB-10102",
      "KB-312",
      "KB-313",
      "KB-314",
      "KB-10405",
      "KB-10406",
      "KB-10407",
      "S10",
      "KB-301",
      "KB-10201",
      "KB-10305",
      "KB-12701",
    ],
    ranges: block(131),
  },
  "api-wp9": {
    ids: [
      "KB-10802",
      "KB-11305",
      "KB-10805",
      "S7",
      "IO-1",
      "IO-4",
      "S15",
      "CSV-7",
      "KB-9302",
      "KB-12702",
    ],
    ranges: block(132),
  },
  "api-wp10": {
    ids: ["KB-802", "KB-801", "S11", "KB-804", "KB-803"],
    ranges: block(133),
  },
  "api-wp11": {
    ids: [
      "S6",
      "F33",
      "F35",
      "EV-3",
      "F29",
      "KB-302",
      "KB-303",
      "KB-401",
      "KB-10701",
      "KB-10704",
      "KB-10804",
      "KB-10806",
      "KB-202",
    ],
    ranges: block(134),
  },
  "api-wp12": {
    ids: [
      "S1",
      "S2",
      "S3",
      "IO-5",
      "IO-6",
      "IO-7",
      "IO-8",
      "IO-3",
      "F37",
      "KB-201",
      "KB-203",
      "KB-204",
      "XLS-6",
      "KB-13302",
    ],
    ranges: block(135),
  },
  "api-wp13": {
    ids: [
      "KB-101",
      "KB-805",
      "S13",
      "KB-102",
      "S18",
      "D7",
      "EV-2",
      "KB-305",
      "KB-10426",
      "EV-4",
      "KB-315",
      "KB-316",
      "KB-317",
      "KB-10206",
      "D13",
      "KB-10422",
    ],
    ranges: block(136),
  },
  /* WP13a (API-D25..D27): admin app to React 18 / Chakra UI 2 / TypeScript 5.9.3, in two sub-steps */
  "api-wp13a1": { ranges: block(155) },
  "api-wp13a2": { ranges: block(156) },
  "api-wp14": {
    ids: [
      "KB-3",
      "KB-603",
      "KB-604",
      "UI-1",
      "KB-11802",
      "KB-10401",
      "UI-8",
      "KB-9501",
      "KB-11803",
      "KB-10404",
      "UI-9",
      "UI-10",
      "KB-605",
      "UI-12",
    ],
    ranges: block(137),
  },
  "api-wp15": {
    ids: ["KB-10408", "D2", "KB-10801", "KB-9102", "S16", "KB-13401"],
    ranges: block(138),
  },
  "api-wp16": { ranges: block(139) },
  "api-wp17": {
    ids: ["KB-11001", "S9", "KB-10702"],
    ranges: block(140),
  },
  "api-wp17b": { ranges: block(154) },
  "api-wp18": { ranges: block(141) },
  "api-wp19": { ranges: block(142) },
  "api-wp20": { ranges: block(143) },
  "api-wp21": { ranges: block(144) },
  "api-wp22": { ranges: block(145) },
  "api-wp23": { ranges: block(146) },
  "api-wp24": { ranges: block(147) },
  "api-wp25": { ranges: block(148) },
  "api-wp26": { ranges: block(149) },
  "api-wp27": { ranges: block(150) },
  "api-wp28": { ranges: block(151) },
  "api-wp29": { ranges: block(152) },
  "api-wp30": { ranges: block(153) },
  "api-wp31": { ranges: block(157) },

  /* round chakra (plan under tag round/chakra) */
  "chakra-wp0": { ranges: block(158) },
  "chakra-wp1": { ranges: block(159) },
  "chakra-wp2": { ranges: block(160) },
  "chakra-wp3": {
    ids: ["A11", "A9", "KB-9505", "KB-10403"],
    ranges: block(161),
  },
  "chakra-wp4": { ranges: block(162) },
  "chakra-wp5": {
    ids: ["UI-11", "UI-4", "KB-11901", "KB-11902"],
    ranges: block(163),
  },
  "chakra-wp6": { ranges: block(164) },
  "chakra-wp7": { ids: ["KB-15805"], ranges: block(165) },
  "chakra-wp8": { ranges: block(166) },
  "chakra-wpv": { ranges: block(167) },
  "chakra-wp9": { ranges: block(168) },
  "chakra-wp10": { ranges: block(169) },

  /* round admin-deps (plan under tag round/admin-deps); ids = at-risk [BUG] tests (watch list, no planned closures) */
  "admin-deps-wp0": { ranges: [...block(170), ...block(182), ...block(183)] },
  "admin-deps-wp1": {
    ids: [
      "KB-10414",
      "KB-10424",
      "KB-10428",
      "KB-9502",
      "KB-17001",
      "KB-18201",
      "KB-18301",
    ],
    ranges: block(171),
  },
  "admin-deps-wp2": {
    ids: [
      "KB-11010",
      "KB-11503",
      "KB-602",
      "KB-11701",
      "KB-11702",
      "KB-15801",
      "KB-15803",
      "KB-15806",
      "A10",
    ],
    ranges: block(172),
  },
  "admin-deps-wp3": {
    ids: [
      "KB-10409",
      "KB-10410",
      "KB-10411",
      "KB-10412",
      "KB-10425",
      "KB-10429",
      "KB-10440",
      "KB-10441",
      "KB-10442",
      "KB-10444",
      "KB-10446",
      "KB-10450",
      "KB-10452",
      "KB-10453",
      "KB-10454",
      "KB-10413",
      "KB-10415",
      "KB-10418",
      "KB-10419",
      "KB-10420",
      "KB-10447",
      "KB-10448",
    ],
    ranges: block(173),
  },
  "admin-deps-wp4": {
    ids: [
      "KB-11003",
      "KB-11004",
      "KB-11009",
      "KB-11502",
      "KB-12101",
      "KB-12102",
    ],
    ranges: block(174),
  },
  "admin-deps-wp5": {
    ids: ["KB-11005", "KB-11006", "KB-12302", "KB-9502"],
    ranges: block(175),
  },
  "admin-deps-wp6": { ids: [], ranges: block(176) },
  "admin-deps-wp7": {
    ids: [
      "KB-12302",
      "KB-12001",
      "KB-12002",
      "KB-12003",
      "KB-12004",
      "KB-12005",
      "KB-12006",
      "KB-12101",
      "KB-12104",
    ],
    ranges: block(177),
  },
  "admin-deps-wp8": { ranges: block(178) },
  "admin-deps-wp8m": {
    ids: ["KB-9502", "KB-9503", "KB-10402", "KB-812"],
    ranges: block(184),
  },
  "admin-deps-wps": { ids: [], ranges: block(185) },
  "admin-deps-wpv": { ranges: block(179) },
  "admin-deps-wp9": { ranges: block(180) },
  "admin-deps-wp10": { ranges: block(181) },

  /* round build-tools (plan in planning/build-tools while open) */
  "build-tools-wp0": { ranges: block(186) },
  "build-tools-wp1": { ids: ["F43", "F44"], ranges: block(187) },

  /* round api-deps (plan in planning/api-deps while open) */
  "api-deps-wp0": { ids: ["F10", "KB-10901"], ranges: block(192) },
  "api-deps-wp1": { ranges: block(193) },
  "api-deps-wp2": { ids: ["F10", "KB-10901"], ranges: block(194) },
  "api-deps-wp3": { ranges: block(195) },
  "api-deps-wp4": { ranges: block(196) },

  /* round fast-track (plan in planning/fast-track while open); ids = the entries each step closes */
  "fast-track-wp0": { ranges: block(200) },
  "fast-track-wp1": {
    ids: [
      "CSV-2",
      "CSV-3",
      "CSV-4",
      "CSV-5",
      "CSV-6",
      "CSV-8",
      "D12",
      "D14",
      "F18",
      "F20",
      "F24",
      "F40",
      "IO-2",
      "KB-4",
      "KB-402",
      "KB-403",
      "KB-404",
      "KB-405",
      "KB-406",
      "KB-501",
      "KB-502",
      "KB-506",
      "KB-806",
      "KB-807",
      "KB-808",
      "KB-809",
      "KB-810",
      "KB-811",
      "KB-9301",
      "KB-9303",
      "KB-9304",
      "KB-9305",
      "KB-9306",
      "KB-9401",
      "KB-19101",
      "KB-19102",
      "KB-19103",
      "KB-19104",
      "XLS-2",
      "XLS-3",
      "XLS-4",
      "XLS-5",
    ],
    ranges: block(201),
  },
  "fast-track-wp2": {
    ids: [
      "BD-1",
      "BD-2",
      "BD-3",
      "BD-4",
      "BD-5",
      "BD-6",
      "BD-7",
      "BD-8",
      "BD-9",
      "BD-10",
      "BD-11",
      "BD-12",
      "BD-13",
      "D3",
      "F4",
      "F5",
      "F7",
      "F25",
      "F26",
      "KB-503",
      "KB-814",
      "KB-817",
      "KB-818",
      "KB-9101",
      "KB-9701",
      "KB-9702",
      "KB-9703",
      "KB-9704",
      "KB-9705",
      "KB-10301",
      "KB-10302",
    ],
    ranges: block(202),
  },
  "fast-track-wp3": {
    ids: [
      "D5",
      "D11",
      "EV-1",
      "F6",
      "F8",
      "F21",
      "F22",
      "F28",
      "F30",
      "F38",
      "IO-9",
      "KB-815",
      "KB-819",
      "KB-841",
      "KB-842",
      "KB-9104",
      "KB-9105",
      "KB-10803",
      "KB-12301",
      "KB-12901",
      "KB-12902",
      "KB-12903",
      "KB-13801",
    ],
    ranges: block(203),
  },
  "fast-track-wp4": {
    ids: [
      "KB-812",
      "KB-813",
      "KB-10103",
      "KB-10104",
      "KB-10105",
      "KB-10202",
      "KB-10203",
      "KB-10204",
      "KB-10205",
      "KB-10207",
      "KB-10208",
      "KB-10209",
      "KB-10303",
      "KB-10304",
    ],
    ranges: block(204),
  },
  "fast-track-wp5": {
    ids: [
      "UI-21",
      "KB-601",
      "KB-10409",
      "KB-10410",
      "KB-10411",
      "KB-10412",
      "KB-10413",
      "KB-10414",
      "KB-10415",
      "KB-10417",
      "KB-10418",
      "KB-10419",
      "KB-10420",
      "KB-10421",
      "KB-10423",
      "KB-10424",
      "KB-10425",
      "KB-10427",
      "KB-10428",
      "KB-10440",
      "KB-10441",
      "KB-10442",
      "KB-10443",
      "KB-10444",
      "KB-10445",
      "KB-10446",
      "KB-10447",
      "KB-10448",
      "KB-10450",
      "KB-10451",
      "KB-10452",
      "KB-10453",
      "KB-10454",
      "KB-11602",
      "KB-11701",
      "KB-11702",
      "KB-12103",
      "KB-13601",
      "KB-15801",
      "KB-15803",
      "KB-15804",
      "KB-15806",
      "KB-17001",
      "KB-18201",
      "KB-18301",
    ],
    ranges: block(205),
  },
  "fast-track-wp6": {
    ids: [
      "A5",
      "KB-10429",
      "A8",
      "A10",
      "KB-5",
      "KB-602",
      "KB-606",
      "KB-816",
      "KB-9502",
      "KB-9503",
      "KB-9504",
      "KB-9506",
      "KB-9601",
      "KB-10402",
      "KB-10449",
      "KB-11007",
      "KB-11009",
      "KB-11010",
      "KB-11101",
      "KB-11102",
      "KB-11303",
      "KB-11501",
      "KB-11502",
      "KB-11503",
      "KB-11801",
      "KB-11903",
      "KB-12001",
      "KB-12002",
      "KB-12003",
      "KB-12004",
      "KB-12005",
      "KB-12006",
      "KB-12101",
      "KB-12102",
      "KB-12104",
      "KB-15802",
      "UI-2",
      "UI-3",
      "UI-5",
      "UI-6",
      "UI-7",
      "UI-13",
    ],
    ranges: block(206),
  },
  "fast-track-wp7": { ranges: block(207) },

  /* round dead-code (plan in planning/dead-code while open) */
  "dead-code-wp0": { ranges: block(210) },
  "dead-code-wp1": { ranges: block(211) },

  /* round graphql-17 (plan in planning/graphql-17 while open): KB-21201, aliased fields are not loaded, is proven in WP0 and closed in WP1 */
  "graphql-17-wp0": { ids: ["KB-21201", "KB-21202"], ranges: block(212) },
  "graphql-17-wp1": { ids: ["KB-21201"], ranges: block(213) },
  "graphql-17-wp2": { ranges: block(214) },
  "graphql-17-wp4": {
    ids: ["KB-21202", "KB-20401", "KB-20301", "KB-702"],
    ranges: block(216),
  },
  "graphql-17-wp5": {
    ids: ["A8", "KB-20601", "KB-20501", "KB-20502", "KB-18701"],
    ranges: block(217),
  },

  /* round joint-1 (plan in planning/joint-1 while open; driven from the frontend session): venue address on events, Bluesky */
  "joint-1-wp0": { ranges: block(220) },
  "joint-1-wp1": { ranges: block(221) },
  "joint-1-wp2": { ranges: block(222) },
  "joint-1-wp3": { ranges: block(223) },

  /* round event-place (plan in planning/event-place while open): an event's full address and own place on the map */
  "event-place-wp0": { ranges: block(224) },
  "event-place-wp1": { ranges: block(225) },
  "event-place-wp2": { ranges: block(226) },
  "event-place-wp3": { ranges: block(227) },
  "event-place-wp4": { ranges: block(228) },
  "event-place-wp5": { ranges: block(229) },

  /* round admin-lists (plan in planning/admin-lists while open): more list columns, stable order, first-date sort, duplicate */
  "admin-lists-wp0": { ranges: block(230) },
  "admin-lists-wp1": { ranges: block(231) },
  "admin-lists-wp2": { ranges: block(232) },
  "admin-lists-wp3": { ranges: block(233) },
  "admin-lists-wp4": { ranges: block(234) },
  "admin-lists-wp5": { ranges: block(235) },
  "admin-lists-wp6": { ranges: block(236) },
  "admin-lists-wp7": { ranges: block(237) },
  "admin-lists-wp8": { ranges: block(238) },
  /* round lint-recommended (plan in planning/lint-recommended while open): Biome recommended rules, promise rules, no explicit any */
  "lint-recommended-wp1": { ranges: block(239) },
  /* round event-end (plan in planning/event-end while open): berlin.de dates without an end, the end time's day in the admin form, validation on save */
  "event-end-wp0": { ranges: block(240) },
  "event-end-wp1": { ranges: block(241) },
  "event-end-wp2": { ranges: block(242) },
};

/** Resolve `--wp WPn` to a scope name. */
export const wpScope = (wp) => `${CURRENT_ROUND}-${String(wp).toLowerCase()}`;

const parseRange = (r) => {
  const m = /^([A-Z]+)-(\d+)\.\.(\d+)$/.exec(r);
  if (!m)
    throw new Error(`bug-scopes: bad range "${r}" (expected e.g. KB-301..319)`);
  return { prefix: m[1], from: Number(m[2]), to: Number(m[3]) };
};

/** Build a predicate (id, modules[]) => boolean for one scope definition. */
export function scopeMatcher(def) {
  const ids = new Set(def.ids ?? []);
  const ranges = (def.ranges ?? []).map(parseRange);
  const patterns = def.patterns ?? [];
  const modules = new Set(def.modules ?? []);
  const exclude = new Set(def.exclude ?? []);
  return (id, entryModules = []) => {
    if (exclude.has(id)) return false;
    if (ids.has(id)) return true;
    const m = /^([A-Z]+)-(\d+)$/.exec(id);
    if (
      m &&
      ranges.some(
        (r) =>
          r.prefix === m[1] && Number(m[2]) >= r.from && Number(m[2]) <= r.to
      )
    )
      return true;
    if (patterns.some((re) => re.test(id))) return true;
    return entryModules.some((x) => modules.has(x));
  };
}

/**
 * A Vitest `-t` / Playwright `--grep` pattern selecting the `[BUG]` tests of the given
 * scopes, or null when a scope cannot be expressed by IDs alone (module-based scopes).
 */
export function scopeTestPattern(names) {
  const alts = [];
  for (const name of names) {
    const def = SCOPES[name];
    if (!def) throw new Error(`unknown scope ${name}`);
    if (def.modules?.length) return null;
    for (const id of def.ids ?? []) alts.push(id.replace(/[-]/g, "\\-"));
    for (const r of (def.ranges ?? []).map(parseRange)) {
      for (let n = r.from; n <= r.to; n += 1) alts.push(`${r.prefix}\\-${n}`);
    }
    for (const re of def.patterns ?? [])
      alts.push(re.source.replace(/^\^/, "").replace(/\$$/, ""));
  }
  return alts.length ? `\\[BUG\\] (?:${alts.join("|")})(?![\\w-])` : null;
}
