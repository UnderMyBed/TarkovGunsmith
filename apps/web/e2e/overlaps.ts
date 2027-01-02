import type { Locator, Page } from "@playwright/test";

/** Whose text runs under what is beside it: names under a counter or a picture. */
export const overlaps = (page: Page) =>
  page.evaluate(() => {
    const textRects = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return [...range.getClientRects()].filter(({ width }) => width > 2);
    };
    const meets = (a: DOMRect, b: DOMRect) =>
      a.left < b.right - 0.5 &&
      b.left < a.right - 0.5 &&
      a.top < b.bottom - 0.5 &&
      b.top < a.bottom - 0.5;
    const found: string[] = [];
    for (const line of document.querySelectorAll("main li")) {
      const boxes = [
        ...line.querySelectorAll("span[aria-hidden]:has(img), div:has(> button[aria-label^=One])"),
      ];
      for (const box of boxes) {
        const others = [
          ...line.querySelectorAll("b, label > span, [role=group] > span, small"),
        ].filter(
          (el) => !el.contains(box) && !box.contains(el) && el.getAttribute("aria-hidden") === null,
        );
        for (const other of others) {
          if (textRects(other).some((rect) => meets(rect, box.getBoundingClientRect()))) {
            found.push((other.textContent ?? "").trim());
          }
        }
      }
    }
    return [...new Set(found)];
  });

/** Whether all a control holds is inside it. */
export const isCut = (locator: Locator) =>
  locator.evaluate(
    (el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
  );

/** Upgrades with long names and every number of items, by the end of their rows’ ids. */
export const UPGRADES = ["rest-space-3", "vents-3", "workbench-3", "intelligence-center-2"];
