// Gate 4: what the released code writes to IndexedDB, that it reads back
// unchanged, and where and when the legacy localStorage copy is imported.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import type { Assessment, SavedState } from "../types/types";
import {
  IndexedDBAdapter,
  DB_NAME,
  DB_STRUCTURAL_VERSION,
  IDB_IMPORT_MARKER,
} from "../utils/storageAdapter";
import { STORAGE_KEY, LEGACY_KEY } from "../utils/storage";
import {
  expectGolden,
  fixtures,
  sha256,
  stableJson,
  FIXED_NOW,
} from "./harness";

let store: Record<string, string>;
let uuid = 0;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(FIXED_NOW), doNotFake: ["setImmediate"] });
  uuid = 0;
  jest
    .spyOn(globalThis.crypto, "randomUUID")
    .mockImplementation(
      () => `00000000-0000-4000-8000-${String(++uuid).padStart(12, "0")}`,
    );
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  store = {};
  (globalThis as { localStorage?: Storage }).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  } as Storage;
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const open = async (): Promise<IndexedDBAdapter> => {
  const a = new IndexedDBAdapter();
  await a.init();
  return a;
};

const request = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

/** Reads a database with the raw API, bypassing the adapter. */
const rawDump = async (name: string) => {
  const db = await request(indexedDB.open(name));
  const out: Record<string, unknown> = { name: db.name, version: db.version };
  for (const s of Array.from(db.objectStoreNames)) {
    const os = db.transaction(s).objectStore(s);
    const [keys, values] = await Promise.all([
      request(os.getAllKeys()),
      request(os.getAll()),
    ]);
    out[s] = {
      keyPath: os.keyPath,
      indexes: Array.from(os.indexNames).map(
        (i) => `${i} on ${String(os.index(i).keyPath)}`,
      ),
      records: keys.map((k, i) => ({ key: k, value: values[i] as unknown })),
    };
  }
  db.close();
  return out;
};

/** An assessment record is large, so the golden keeps its field names and a
 *  digest; gate 5's YAML goldens show the same content in readable form. */
const summarise = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(summarise);
  if (!v || typeof v !== "object") return v;
  const o = v as Record<string, unknown>;
  if ("sourceStructure" in o && "progress" in o) {
    return {
      id: o.id,
      meta: o.meta,
      fields: Object.keys(o).sort().join(" "),
      sha256: sha256(stableJson(o)),
    };
  }
  return Object.fromEntries(
    Object.entries(o).map(([k, x]) => [k, summarise(x)]),
  );
};

const all = Object.values(fixtures) as Assessment[];
const savedState = (): SavedState => ({
  stateSchemaVersion: 2,
  activeId: fixtures.full.id,
  assessments: structuredClone(all),
});

describe("IndexedDB records", () => {
  it("writes the golden database for the fixtures", async () => {
    const adapter = await open();
    await adapter.writeSavedState(savedState());
    await adapter.recordExport(fixtures.full.id, FIXED_NOW);
    await adapter.snapshotRevision(fixtures.quick, "pre-import");
    await adapter.saveScopeTemplate({
      id: "tpl-1",
      name: "Issuing CA only",
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
      outOfScopeCategoryKeys: ["R.knowledge-and-training"],
      outOfScopeRequirementKeys: [],
      dataVersion: "2.0.0",
    });
    adapter.close();
    expectGolden(
      "storage.idb.txt",
      stableJson(summarise(await rawDump(DB_NAME))),
    );
    expect((await indexedDB.databases()).map((d) => d.name)).toEqual([DB_NAME]);
    expect([DB_NAME, DB_STRUCTURAL_VERSION]).toEqual(["pkimm-sa", 1]);
  });

  it("stores each assessment exactly as handed in and reads it back identically", async () => {
    const first = await open();
    await first.writeSavedState(savedState());
    first.close();
    const raw = (await rawDump(DB_NAME)) as unknown as {
      assessments: { records: { key: string; value: Assessment }[] };
    };
    for (const a of all) {
      const rec = raw.assessments.records.find((r) => r.key === a.id)!;
      expect(stableJson(rec.value)).toBe(stableJson(a));
    }
    const second = await open();
    const read = await second.readSavedState();
    expect(JSON.stringify(read)).toBe(JSON.stringify(savedState()));
    // A second write of what was read changes nothing in the database.
    const before = stableJson(await rawDump(DB_NAME));
    await second.writeSavedState(read!);
    second.close();
    expect(stableJson(await rawDump(DB_NAME))).toBe(before);
  });

  it("stamps a quick-only state 1 and any v2 content 2", async () => {
    const adapter = await open();
    const quick: SavedState = {
      stateSchemaVersion: 1,
      activeId: fixtures.quick.id,
      assessments: [structuredClone(fixtures.quick)],
    };
    await adapter.writeSavedState(quick);
    expect((await adapter.readSavedState())!.stateSchemaVersion).toBe(1);
    // The stored stamp was 1, so this write also snapshots "pre-migration".
    await adapter.writeSavedState({
      ...quick,
      assessments: [...quick.assessments, structuredClone(fixtures.partial)],
    });
    expect((await adapter.readSavedState())!.stateSchemaVersion).toBe(2);
    const reasons = (await adapter.listRevisions(fixtures.quick.id)).map(
      (r) => r.reason,
    );
    expect(reasons).toEqual(["pre-migration", "timer"]);
    adapter.close();
    // On a fresh database, v2 content is stamped 2 whatever the caller says.
    (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
    const fresh = await open();
    await fresh.writeSavedState({
      stateSchemaVersion: 1,
      activeId: null,
      assessments: [structuredClone(fixtures.partial)],
    });
    expect((await fresh.readSavedState())!.stateSchemaVersion).toBe(2);
    fresh.close();
  });
});

describe("legacy localStorage import", () => {
  const legacy: SavedState = {
    stateSchemaVersion: 1,
    activeId: fixtures.quick.id,
    assessments: [fixtures.quick],
  };
  const OTHER_DB = "pqcmm-sa";
  const openOther = async () => {
    const r = indexedDB.open(OTHER_DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("assessments", { keyPath: "id" });
      r.result.createObjectStore("meta");
    };
    (await request(r)).close();
  };

  it("uses fixed key, marker and database names", () => {
    expect([STORAGE_KEY, LEGACY_KEY, IDB_IMPORT_MARKER, DB_NAME]).toEqual([
      "pkimm-sa",
      "assessmentData",
      "pkimm-sa-idb-imported",
      "pkimm-sa",
    ]);
  });

  it("copies localStorage['pkimm-sa'] into the pkimm-sa database once, sets the marker last and leaves the source alone", async () => {
    const source = JSON.stringify(legacy);
    store[STORAGE_KEY] = source;
    store[LEGACY_KEY] = '{"untouched":true}';
    const calls: string[] = [];
    const setItem = localStorage.setItem;
    localStorage.setItem = (k, v) => {
      calls.push(k);
      setItem(k, v);
    };
    const adapter = await open();
    const state = await adapter.readSavedState();
    expect(stableJson(state!.assessments)).toBe(stableJson(legacy.assessments));
    expect(state!.activeId).toBe(fixtures.quick.id);
    expect(calls).toEqual([IDB_IMPORT_MARKER]);
    expect(store).toEqual({
      [STORAGE_KEY]: source,
      [LEGACY_KEY]: '{"untouched":true}',
      [IDB_IMPORT_MARKER]: FIXED_NOW,
    });
    adapter.close();
    // Second open: data already in IndexedDB, nothing is imported or marked.
    store[STORAGE_KEY] = JSON.stringify({ ...legacy, assessments: [] });
    const again = await open();
    expect((await again.readSavedState())!.assessments).toHaveLength(1);
    expect(calls).toEqual([IDB_IMPORT_MARKER]);
    again.close();
  });

  it("does not import when the marker is already set", async () => {
    store[STORAGE_KEY] = JSON.stringify(legacy);
    store[IDB_IMPORT_MARKER] = "2026-01-01T00:00:00.000Z";
    const adapter = await open();
    expect(await adapter.readSavedState()).toBeNull();
    expect(store[IDB_IMPORT_MARKER]).toBe("2026-01-01T00:00:00.000Z");
    adapter.close();
  });

  it("still lands in pkimm-sa when another database on the origin was opened first", async () => {
    store[STORAGE_KEY] = JSON.stringify(legacy);
    await openOther();
    expect(store[IDB_IMPORT_MARKER]).toBeUndefined();
    const adapter = await open();
    expect(
      (await adapter.readSavedState())!.assessments.map((a) => a.id),
    ).toEqual([fixtures.quick.id]);
    adapter.close();
    const other = (await rawDump(OTHER_DB)) as unknown as Record<
      string,
      { records: unknown[] }
    >;
    expect(other.assessments.records).toEqual([]);
    expect(other.meta.records).toEqual([]);
    expect((await indexedDB.databases()).map((d) => d.name).sort()).toEqual([
      DB_NAME,
      OTHER_DB,
    ]);
  });
});
