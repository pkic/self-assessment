// Gate 8: what a host page and a keyboard user can rely on: the custom
// element and its attributes, the bundle's exports, and the requirement
// card's shortcuts, exercised in the mounted widget.
import { act, fireEvent, waitFor } from "@testing-library/react";
import { mountWidget, settle } from "./walkViews";
import * as entry from "../index";

const click = (el: Element) =>
  act(async () => {
    fireEvent.click(el);
  });
const key = (el: Element, k: string) =>
  act(async () => {
    fireEvent.keyDown(el, { key: k });
  });
const buttonNamed = (root: Element, name: string): HTMLElement =>
  Array.from(root.querySelectorAll<HTMLElement>("button")).find(
    (b) => b.textContent?.trim() === name,
  )!;

describe("custom element", () => {
  it("is registered as <self-assessment> and observes no attribute", () => {
    const ctor = customElements.get("self-assessment") as
      | (CustomElementConstructor & { observedAttributes?: string[] })
      | undefined;
    expect(ctor).toBeDefined();
    expect(ctor!.observedAttributes).toBeUndefined();
    expect("attributeChangedCallback" in ctor!.prototype).toBe(false);
    expect(Object.getOwnPropertyNames(ctor!.prototype).sort()).toEqual([
      "connectedCallback",
      "constructor",
      "disconnectedCallback",
    ]);
  });

  it("reads exactly seven attributes, once, when connected, and renders in light DOM", async () => {
    const el = document.createElement("self-assessment");
    el.setAttribute("modes", "self");
    const read: string[] = [];
    const getAttribute = el.getAttribute.bind(el);
    el.getAttribute = (name: string) => {
      read.push(name);
      return getAttribute(name);
    };
    await act(async () => {
      document.body.appendChild(el);
    });
    expect(read).toEqual([
      "dataUrl",
      "referencesUrl",
      "modes",
      "profile",
      "profileUrl",
      "model",
      "modelVersion",
    ]);
    await waitFor(() =>
      expect(el.querySelector(".pkimm-assessment-container")).not.toBeNull(),
    );
    expect(el.shadowRoot).toBeNull();
    // A later attribute change is not picked up (no observedAttributes).
    await act(async () => {
      el.setAttribute("modes", "full");
    });
    expect(read).toHaveLength(7);
    await act(async () => {
      el.remove();
    });
    expect(el.childElementCount).toBe(0);
  });

  it("the entry module exports nothing (the UMD global is an empty object)", () => {
    expect(Object.keys(entry)).toEqual([]);
  });
});

describe("requirement card keyboard shortcuts", () => {
  it("digits rate, f flags, n and p move, text fields are exempt", async () => {
    const { root, unmount } = await mountWidget("full");
    try {
      await click(buttonNamed(root, "Full"));
      await click(buttonNamed(root, "Governance"));
      await settle(20);
      const cards = () =>
        Array.from(
          root.querySelectorAll<HTMLElement>(
            '[data-testid^="requirement-card-"]',
          ),
        );
      const level = (card: Element) =>
        card.querySelector('[role="radio"][aria-checked="true"]')?.textContent;
      const flag = (card: Element) =>
        card.querySelector(".pkimm-flag-toggle")!.getAttribute("aria-pressed");
      const [first, second] = cards();
      expect(first.tabIndex).toBe(0);

      for (const digit of ["3", "5", "0", "1"]) {
        await key(first, digit);
        expect(level(cards()[0])).toBe(digit);
      }
      for (const ignored of ["6", "9", "a", "Enter"]) {
        await key(first, ignored);
        expect(level(cards()[0])).toBe("1");
      }

      expect(flag(first)).toBe("true");
      await key(first, "f");
      expect(flag(cards()[0])).toBe("false");
      await key(first, "F");
      expect(flag(cards()[0])).toBe("true");

      first.focus();
      await key(first, "n");
      expect(document.activeElement).toBe(second);
      await key(second, "p");
      expect(document.activeElement).toBe(first);
      await key(second, "N");
      await key(cards()[2], "P");
      expect(document.activeElement).toBe(second);

      // Typing in a text field never triggers a shortcut.
      const notes = first.querySelector("textarea")!;
      await key(notes, "4");
      await key(notes, "f");
      expect(level(cards()[0])).toBe("1");
      expect(flag(cards()[0])).toBe("true");
      // Released behaviour, pinned as it is: a <select> inside the card is
      // not exempt, so a digit typed on the contact picker rates the card.
      await key(first.querySelector("select")!, "4");
      expect(level(cards()[0])).toBe("4");
      await key(first, "1");

      // Arrow keys inside the level group move the rating and the focus.
      const radio = first.querySelector<HTMLElement>(
        '[role="radio"][aria-checked="true"]',
      )!;
      await key(radio, "ArrowRight");
      expect(level(cards()[0])).toBe("2");
      expect(document.activeElement?.textContent).toBe("2");
      await key(document.activeElement!, "ArrowLeft");
      expect(level(cards()[0])).toBe("1");
    } finally {
      unmount();
    }
  }, 60000);
});
