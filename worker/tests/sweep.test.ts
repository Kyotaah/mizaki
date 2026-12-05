import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { runRobloxMilestoneSweep } from "../jobs/robloxSweep.ts";
import { type FakeWorld, installFakeFetch, makeEnv, newWorld } from "./fakes.ts";

let restore: () => void = () => undefined;

function setup(world: FakeWorld) {
  restore = installFakeFetch(world);
  return makeEnv();
}

describe("Roblox milestone sweep", () => {
  beforeEach(() => {
    // Silence expected error logs from failure-path tests.
    console.error = () => undefined;
  });

  afterEach(() => restore());

  it("does nothing (one request) when no milestones are configured", async () => {
    const world = newWorld();
    const result = await runRobloxMilestoneSweep(setup(world));

    assert.equal(result.definitions, 0);
    assert.equal(result.profilesChecked, 0);
    assert.equal(result.requestsUsed, 1);
    assert.equal(world.checkedPatches.length, 0);
  });

  it("awards milestones and marks every finished member as checked in one update", async () => {
    const world = newWorld({
      definitions: [
        { id: "d-10", requirement_value: { count: 10 } },
        { id: "d-500", requirement_value: { count: 500 } },
      ],
      profiles: [
        { id: "p1", roblox_user_id: 101 },
        { id: "p2", roblox_user_id: 102 },
        { id: "p3", roblox_user_id: 103 },
      ],
      inventories: {
        101: { pages: 1, lastPage: 40 },
        102: { pages: 1, lastPage: 3 },
        103: { pages: 6, lastPage: 20 },
      },
    });

    const result = await runRobloxMilestoneSweep(setup(world));

    assert.equal(result.profilesChecked, 3);
    assert.equal(result.profileFailures, 0);
    assert.equal(result.stoppedEarly, false);
    // p1 (40 badges): 10. p2 (3): none. p3 (520): 10 and 500.
    assert.equal(result.awarded, 3);
    assert.deepEqual(world.checkedPatches, ["p1", "p2", "p3"]);
    assert.equal(world.calls.filter((c) => c.method === "PATCH").length, 1);
  });

  it("stays within the request limit and leaves unfinished members for the next run", async () => {
    const world = newWorld({
      definitions: [{ id: "d", requirement_value: { count: 1 } }],
      profiles: [
        { id: "p1", roblox_user_id: 1 },
        { id: "p2", roblox_user_id: 2 },
        { id: "p3", roblox_user_id: 3 },
      ],
      inventories: { 1: { pages: 1, lastPage: 5 }, 2: { pages: 1, lastPage: 5 }, 3: { pages: 1, lastPage: 5 } },
    });

    // 2 (setup) + 3 per member + 1 reserved update: room for exactly one member at limit 9.
    const result = await runRobloxMilestoneSweep(setup(world), 9);

    assert.ok(result.requestsUsed <= 9, `used ${result.requestsUsed}`);
    assert.equal(result.stoppedEarly, true);
    assert.ok(world.checkedPatches.length < 3);
    assert.ok(world.calls.length <= 9);
  });

  it("still marks a permanently failing member as checked so the queue keeps moving", async () => {
    const world = newWorld({
      definitions: [{ id: "d", requirement_value: { count: 1 } }],
      profiles: [
        { id: "gone", roblox_user_id: 7 },
        { id: "ok", roblox_user_id: 8 },
      ],
      inventories: { 7: "missing", 8: { pages: 1, lastPage: 2 } },
    });

    const result = await runRobloxMilestoneSweep(setup(world));

    assert.equal(result.profileFailures, 1);
    assert.equal(result.profilesChecked, 2);
    assert.deepEqual(world.checkedPatches, ["gone", "ok"]);
    assert.equal(result.awarded, 1);
  });

  it("treats very large inventories as a lower bound: awards, but stores no progress", async () => {
    const world = newWorld({
      definitions: [{ id: "d", requirement_value: { count: 100 } }],
      profiles: [{ id: "whale", roblox_user_id: 9 }],
      // 60 pages > the 30 page safety cap, so the count is incomplete.
      inventories: { 9: { pages: 60 } },
    });

    const result = await runRobloxMilestoneSweep(setup(world), 50);

    assert.equal(result.awarded, 1);
    assert.equal(world.progressWrites.length, 0);
    assert.deepEqual(world.checkedPatches, ["whale"]);
  });
});
