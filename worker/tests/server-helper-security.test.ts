import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const migration = readFileSync(
  new URL("../../supabase/migrations/20261207160000_restrict_server_helper_rpcs.sql", import.meta.url),
  "utf8",
);

function functionDefinition(name: string): string {
  const start = migration.indexOf(`create or replace function public.${name}`);
  assert.notEqual(start, -1, `missing function definition: ${name}`);
  const end = migration.indexOf("$$;", start);
  assert.notEqual(end, -1, `unterminated function definition: ${name}`);
  return migration.slice(start, end + 3);
}

describe("server metadata helper RPC access", () => {
  for (const name of ["server_owner", "member_rank"]) {
    it(`${name} only returns data to a server member or its owner`, () => {
      const definition = functionDefinition(name);
      assert.match(definition, /security definer/i);
      assert.match(definition, /auth\.uid\(\)/i);
      assert.match(definition, /s\.owner_id\s*=\s*auth\.uid\(\)/i);
      assert.match(definition, /m\.server_id\s*=\s*s\.id[\s\S]*m\.user_id\s*=\s*auth\.uid\(\)/i);
    });
  }
});
