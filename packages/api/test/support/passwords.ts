/**
 * bcrypt hashes for test users: cost 4, hashed once per process and cached.
 * The API's bcrypt.compare accepts any cost.
 *
 *   await hashPassword("pw-editor")
 */
import bcrypt from "bcrypt";

const cache = new Map<string, Promise<string>>();

export function hashPassword(plain: string): Promise<string> {
  let hit = cache.get(plain);
  if (!hit) {
    hit = bcrypt.hash(plain, 4);
    cache.set(plain, hit);
  }
  return hit;
}
