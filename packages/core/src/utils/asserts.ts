import { isNonEmptyString } from "./typeguards.js";

type MsgOrErrorFactory = string | (() => Error);

// Assertion functions are only usable through a name that has an explicit type,
// so the shape of the object is written out.
interface AssertsApi {
  isPresent<T>(
    v: T,
    msgOrErrorFactory?: MsgOrErrorFactory
  ): asserts v is NonNullable<T>;
  safeInteger(
    v: unknown,
    msgOrErrorFactory?: MsgOrErrorFactory
  ): asserts v is number;
  nonEmptyString(
    v: unknown,
    msgOrErrorFactory?: MsgOrErrorFactory,
    /** auto-trim, default true */
    trim?: boolean
  ): asserts v is string;
  isBoolean(
    v: unknown,
    msgOrErrorFactory?: MsgOrErrorFactory
  ): asserts v is boolean;
  never(v: never, msg?: string): never;
}

const createException = (
  msgOrErrorFactory?: MsgOrErrorFactory,
  fallbackMsg?: string
): Error => {
  if (
    typeof msgOrErrorFactory === "string" ||
    msgOrErrorFactory === undefined
  ) {
    throw new Error(
      `${msgOrErrorFactory ?? fallbackMsg ?? "Assertion did not pass."}`
    );
  }
  throw msgOrErrorFactory();
};

export const Asserts: AssertsApi = {
  isPresent<T>(
    v: T,
    msgOrErrorFactory?: MsgOrErrorFactory
  ): asserts v is NonNullable<T> {
    if (v === null || v === undefined) {
      throw createException(msgOrErrorFactory, "Value is null or undefined.");
    }
  },

  safeInteger(
    v: unknown,
    msgOrErrorFactory?: MsgOrErrorFactory
  ): asserts v is number {
    const test = parseInt(`${v}`, 10);
    if (typeof test !== "number" || !Number.isSafeInteger(test)) {
      throw createException(msgOrErrorFactory, "Value is not a safe integer");
    }
  },

  nonEmptyString(
    v: unknown,
    msgOrErrorFactory?: MsgOrErrorFactory,
    trim?: boolean
  ): asserts v is string {
    if (!isNonEmptyString(v, trim ?? true)) {
      throw createException(msgOrErrorFactory);
    }
  },

  isBoolean(
    v: unknown,
    msgOrErrorFactory?: MsgOrErrorFactory
  ): asserts v is boolean {
    if (v !== false && v !== true) {
      throw createException(msgOrErrorFactory);
    }
  },

  never(_v: never, msg?: string): never {
    throw new Error(msg ?? "Unexpected value");
  },
};

type SafeGuardLogger = { error(e: unknown): void };

/** Reads an env-style value as the given type; a missing or wrong value logs and gives the fallback. */
export function safeGuardVariable(
  logger: SafeGuardLogger,
  type: "string",
  v: unknown,
  f: string,
  message: string
): string;
export function safeGuardVariable(
  logger: SafeGuardLogger,
  type: "int",
  v: unknown,
  f: number,
  message: string
): number;
export function safeGuardVariable(
  logger: SafeGuardLogger,
  type: "boolean",
  v: unknown,
  f: boolean,
  message: string
): boolean;
export function safeGuardVariable(
  logger: SafeGuardLogger,
  type: "string" | "int" | "boolean",
  v: unknown,
  f: unknown,
  message: string
): unknown {
  try {
    if (type === "string") {
      Asserts.nonEmptyString(v, message);
      return v;
    }
    if (type === "int") {
      Asserts.safeInteger(v, message);
      return parseInt(`${v}`, 10);
    }
    if (type === "boolean") {
      Asserts.isBoolean(v, message);
      return Boolean(v) && `${v}` !== "false";
    }
  } catch (Err) {
    logger.error(Err);
    return f;
  }
}

export default Asserts;
