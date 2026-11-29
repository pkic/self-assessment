// Gate 4 (first run): the records the mounted widget itself writes to an
// empty browser, read back with the raw IndexedDB API.
import { mountWidget } from "./walkViews";
import { expectGolden, sha256, stableJson } from "./harness";

const request = <T,>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

it("first run writes the golden records and nothing to localStorage", async () => {
  let n = 0;
  jest
    .spyOn(globalThis.crypto, "randomUUID")
    .mockImplementation(
      () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
    );
  const { unmount } = await mountWidget("empty");
  unmount();
  expect((await indexedDB.databases()).map((d) => d.name)).toEqual([
    "pkimm-sa",
  ]);
  const db = await request(indexedDB.open("pkimm-sa"));
  const out: Record<string, unknown> = {};
  for (const s of Array.from(db.objectStoreNames)) {
    const os = db.transaction(s).objectStore(s);
    const keys = await request(os.getAllKeys());
    const values = await request(os.getAll());
    out[s] = keys.map((key, i) => ({ key, value: values[i] as unknown }));
  }
  db.close();
  // The name snapshot is as long as the model: keep its size and digest.
  const compact = JSON.parse(stableJson(out), (k, v: unknown) =>
    k === "sourceStructure"
      ? `${Object.keys((v as { byKey: object }).byKey).length} keys, sha256 ${sha256(stableJson(v))}`
      : v,
  ) as unknown;
  expectGolden("storage.firstRun.txt", stableJson(compact));
  expect(Object.keys(localStorage)).toEqual([]);
}, 60000);
