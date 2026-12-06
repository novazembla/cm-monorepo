/**
 * Staging seed: the dev seed with `--staging` (`npm run package:api:db:seed:staging:init -- --passwords <file>`),
 * run in-process against the test DB (packages/api/src/db/seed/dev/README.md, "Staging seed").
 * Users outside the seed keep their row, password, sessions and profile image; the four role logins take
 * their passwords from the password file, every other seed user gets a random one.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import bcrypt from "bcrypt";
import { describe, expect, it } from "vitest";
import { testDb } from "../../support/db";
import { runScript } from "../../support/scripts";

type Counts = Record<string, number>;

const PASSWORDS = {
  "administrator@user.com": "staging-admin-pass-1",
  "editor@user.com": "staging-editor-pass-2",
  "contributor@user.com": "staging-contrib-pass-3",
  "user@user.com": "staging-user-pass-4",
};

const writePasswordFile = (content: unknown) => {
  const dir = mkdtempSync(join(tmpdir(), "cm-staging-seed-"));
  const file = join(dir, "seed-passwords.json");
  writeFileSync(
    file,
    typeof content === "string" ? content : JSON.stringify(content)
  );
  return file;
};

const runSeed = (
  argv: string[],
  env: Record<string, string | undefined> = {}
) =>
  runScript("dev-seed", argv, {
    env: { SEED_PASSWORDS_FILE: undefined, ...env },
  }) as Promise<Counts>;

/** a real staging account with a session and a profile image, plus a leftover seed account from an earlier dev seed */
async function existingUsers() {
  const db = testDb();
  const realHash = await bcrypt.hash("real-person-password", 4);
  const real = await db.user.create({
    data: {
      email: "real.person@example.org",
      firstName: "Real",
      lastName: "Person",
      role: "administrator",
      password: realHash,
      emailVerified: true,
      acceptedTerms: true,
      ownsEventImports: true,
    },
  });
  const avatar = await db.image.create({
    data: {
      nanoid: "realperson0001",
      meta: { uploadFolder: "/img/2026/11", originalFileName: "me.jpg" },
      type: "profile",
      owner: { connect: { id: real.id } },
    },
  });
  await db.user.update({
    where: { id: real.id },
    data: { profileImage: { connect: { id: avatar.id } } },
  });
  await db.token.create({
    data: {
      token: "real-session",
      type: "refresh",
      userId: real.id,
      expires: new Date(Date.now() + 86_400_000),
    },
  });
  const leftover = await db.user.create({
    data: {
      email: "administrator@user.com",
      firstName: "Ada",
      lastName: "Administrator",
      role: "administrator",
      password: await bcrypt.hash("administrator", 4),
    },
  });
  await db.token.create({
    data: {
      token: "leftover-session",
      type: "refresh",
      userId: leftover.id,
      expires: new Date(Date.now() + 86_400_000),
    },
  });
  return { real, realHash, avatar };
}

describe("staging seed", () => {
  it("refuses to run without a password file, or with a file that misses a role login, has an unknown entry or a password under ten characters, and leaves the database as it was", async () => {
    const { real } = await existingUsers();
    const db = testDb();
    const before = await db.user.count();

    await expect(runSeed(["--reset", "--staging"])).rejects.toThrow(
      /password file/
    );
    const { "user@user.com": _omitted, ...threeOnly } = PASSWORDS;
    await expect(
      runSeed([
        "--reset",
        "--staging",
        "--passwords",
        writePasswordFile(threeOnly),
      ])
    ).rejects.toThrow(/missing: user@user\.com/);
    await expect(
      runSeed([
        "--reset",
        "--staging",
        "--passwords",
        writePasswordFile({
          ...PASSWORDS,
          "editr@user.com": "long-enough-123",
        }),
      ])
    ).rejects.toThrow(/unknown entries: editr@user\.com/);
    await expect(
      runSeed([
        "--reset",
        "--staging",
        `--passwords=${writePasswordFile({ ...PASSWORDS, "editor@user.com": "short" })}`,
      ])
    ).rejects.toThrow(/at least 10 characters: editor@user\.com/);
    await expect(
      runSeed(["--reset", "--staging", "--passwords", writePasswordFile("{")])
    ).rejects.toThrow(/not valid JSON/);

    expect(await db.user.count()).toBe(before);
    expect(await db.user.findUnique({ where: { id: real.id } })).not.toBeNull();
    expect(await db.token.count()).toBe(2);
  }, 600_000);

  it("keeps users outside the seed with password, session and profile image, sets the role logins from the file, gives the other seed users random passwords, and a second run gives the same result", async () => {
    const { real, realHash, avatar } = await existingUsers();
    const db = testDb();
    const file = writePasswordFile(PASSWORDS);
    // every account the test setup or this test made outside the seed's addresses is kept
    const { USERS } = await import("../../../src/db/seed/dev/data/users");
    const keptUsers = await db.user.count({
      where: { email: { notIn: USERS.map((u) => u.email) } },
    });

    const first = await runSeed(
      ["--reset", "--staging", "--skip-image-conversion"],
      {
        SEED_PASSWORDS_FILE: file,
      }
    );
    const second = await runSeed([
      "--reset",
      "--staging",
      "--passwords",
      file,
      "--skip-image-conversion",
    ]);

    // the real user is untouched
    const kept = await db.user.findUnique({
      where: { id: real.id },
      include: { profileImage: true, tokens: true },
    });
    expect
      .soft({
        email: kept?.email,
        password: kept?.password,
        profileImageId: kept?.profileImageId,
        profileImageNanoid: kept?.profileImage?.nanoid,
        tokens: kept?.tokens.map((t) => t.token),
        ownsEventImports: kept?.ownsEventImports,
      })
      .toEqual({
        email: "real.person@example.org",
        password: realHash,
        profileImageId: avatar.id,
        profileImageNanoid: "realperson0001",
        tokens: ["real-session"],
        ownsEventImports: true,
      });

    // the dev seed's edit links, with their fixed token, are not written on a server
    expect.soft(await db.shareLink.count()).toBe(0);

    // the leftover seed account and its session are gone; the role logins use the file's passwords
    expect
      .soft(await db.token.findMany({ select: { token: true } }))
      .toEqual([{ token: "real-session" }]);
    const roleLogins = await db.user.findMany({
      where: { email: { in: Object.keys(PASSWORDS) } },
      select: { email: true, password: true, role: true },
    });
    expect.soft(roleLogins).toHaveLength(4);
    for (const u of roleLogins) {
      expect
        .soft(
          await bcrypt.compare(
            PASSWORDS[u.email as keyof typeof PASSWORDS],
            u.password
          ),
          `${u.email} has the password from the file`
        )
        .toBe(true);
      expect
        .soft(
          await bcrypt.compare(u.role, u.password),
          `${u.email} not the role name`
        )
        .toBe(false);
    }

    // every other seed user has a random password: not the role name, and no two alike
    const others = await db.user.findMany({
      where: {
        email: {
          notIn: [...Object.keys(PASSWORDS), "real.person@example.org"],
        },
      },
      select: { email: true, password: true, role: true },
    });
    expect.soft(others.length).toBeGreaterThan(20);
    for (const u of others.slice(0, 5))
      expect
        .soft(
          await bcrypt.compare(u.role, u.password),
          `${u.email} not the role name`
        )
        .toBe(false);
    expect
      .soft(new Set(others.map((u) => u.password)).size)
      .toBe(others.length);

    // the real user is already the import owner: the seed adds no second one
    expect
      .soft(
        await db.user.findMany({
          where: { ownsEventImports: true },
          select: { email: true },
        })
      )
      .toEqual([{ email: "real.person@example.org" }]);

    // the content is the dev data set, once (no duplicates after the second run)
    expect.soft(second).toEqual(first);
    expect
      .soft({
        users: second.users,
        tours: second.tours,
        pages: second.pages,
        taxonomies: second.taxonomies,
        locationPages: Math.ceil(second.locations / 30),
      })
      .toEqual({
        users: keptUsers + USERS.length,
        tours: 15,
        pages: 39,
        taxonomies: 5,
        locationPages: 4,
      });
  }, 600_000);

  it("dev seed: a password file sets the four role logins, every other seed user keeps the role name as password", async () => {
    const db = testDb();
    await runSeed([
      "--reset",
      "--passwords",
      writePasswordFile(PASSWORDS),
      "--skip-image-conversion",
    ]);
    const admin = await db.user.findUniqueOrThrow({
      where: { email: "administrator@user.com" },
    });
    const second = await db.user.findUniqueOrThrow({
      where: { email: "administrator2@user.com" },
    });
    expect
      .soft({
        adminFromFile: await bcrypt.compare(
          PASSWORDS["administrator@user.com"],
          admin.password
        ),
        secondAdminRoleName: await bcrypt.compare(
          "administrator",
          second.password
        ),
      })
      .toEqual({ adminFromFile: true, secondAdminRoleName: true });
  }, 600_000);
});
