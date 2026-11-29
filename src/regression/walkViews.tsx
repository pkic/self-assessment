// Mounts the real widget in jsdom and visits every tab in Self and Full view
// (gates 1 and 2). Three module mocks keep canvas and the ESM PDF renderer out
// of jsdom; everything else is the released code against fake-indexeddb.
import React from "react";
import { render, waitFor, fireEvent, act } from "@testing-library/react";
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { FIXED_NOW, fixtures, type FixtureName } from "./harness";

jest.mock("react-chartjs-2", () => ({
  Radar: () => <div data-testid="radar" />,
}));
jest.mock("chart.js", () => ({
  Chart: { register: () => {} },
  RadialLinearScale: {},
  PointElement: {},
  LineElement: {},
  Filler: {},
  Tooltip: {},
  Legend: {},
}));
jest.mock("@react-pdf/renderer", () => {
  const C = () => null;
  return new Proxy(
    {
      __esModule: true,
      Font: { register: () => {}, registerHyphenationCallback: () => {} },
      StyleSheet: { create: (x: unknown) => x },
      pdf: () => ({ toBlob: async () => new Blob() }),
    },
    { get: (t: Record<string, unknown>, k: string) => (k in t ? t[k] : C) },
  );
});

import App from "../App";
import {
  IndexedDBAdapter,
  resetStorageAdapterForTests,
} from "../utils/storageAdapter";

// jsdom has no structuredClone, which fake-indexeddb needs for every put.
globalThis.structuredClone ??= <T,>(v: T): T => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const v8 = require("v8") as typeof import("v8");
  return v8.deserialize(v8.serialize(v)) as T;
};

const REAL_TIMERS = [
  "hrtime",
  "nextTick",
  "performance",
  "queueMicrotask",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "requestIdleCallback",
  "cancelIdleCallback",
  "setImmediate",
  "clearImmediate",
  "setInterval",
  "clearInterval",
  "setTimeout",
  "clearTimeout",
] as const;

export interface View {
  key: string; // "self / Overview"
  root: HTMLElement; // document.body
  panel: HTMLElement | null; // the tab panel
}

export const settle = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const tabButtons = (root: Element) =>
  Array.from(root.querySelectorAll<HTMLElement>(".pkimm-tabs button"));

/** Mount the widget on a fresh database holding one fixture ("empty" is a
 *  true first run on an empty database), with the clock fixed. */
export const mountWidget = async (
  fixture: FixtureName,
): Promise<{ root: HTMLElement; unmount: () => void }> => {
  jest.useFakeTimers({ now: new Date(FIXED_NOW), doNotFake: [...REAL_TIMERS] });
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  localStorage.clear();
  resetStorageAdapterForTests();
  document.documentElement.style.setProperty(
    "--pkimm-scroll-query-selector",
    "window",
  );
  globalThis.scrollTo = () => {};
  if (fixture !== "empty") {
    const adapter = new IndexedDBAdapter();
    await adapter.init();
    const a = fixtures[fixture];
    await adapter.writeSavedState({
      stateSchemaVersion: 2,
      activeId: a.id,
      assessments: [a],
    });
    adapter.close();
  }
  const view = render(<App dataUrl={null} referencesUrl={null} />);
  const root = document.body;
  await waitFor(() => expect(tabButtons(root).length).toBeGreaterThan(6), {
    timeout: 20000,
  });
  await settle(400); // past the 300 ms write debounce
  return {
    root,
    unmount: () => {
      view.unmount();
      jest.useRealTimers();
    },
  };
};

/** Mount the widget for one fixture and call `visit` on each tab view, Self
 *  then Full. */
export const walkViews = async (
  fixture: FixtureName,
  visit: (view: View) => void,
): Promise<void> => {
  const { root, unmount } = await mountWidget(fixture);
  try {
    for (const mode of ["self", "full"]) {
      const sw = Array.from(root.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === (mode === "self" ? "Self" : "Full"),
      );
      if (!sw) throw new Error(`no ${mode} view switch`);
      await act(async () => {
        fireEvent.click(sw);
      });
      const labels = tabButtons(root).map((b) => b.textContent ?? "");
      for (const label of labels) {
        const tab = tabButtons(root).find((b) => b.textContent === label)!;
        await act(async () => {
          fireEvent.click(tab);
        });
        await settle(20);
        visit({
          key: `${mode} / ${label}`,
          root,
          panel: root.querySelector(".pkimm-categories-container"),
        });
      }
    }
  } finally {
    unmount();
  }
};
