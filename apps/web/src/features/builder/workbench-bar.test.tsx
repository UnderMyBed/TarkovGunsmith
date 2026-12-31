// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderPage } from "../../test/render-page.js";
import { WorkbenchBar, type WorkbenchBarProps } from "./workbench-bar.js";

afterEach(() => cleanup());

async function renderBar(props: Partial<WorkbenchBarProps> = {}) {
  await renderPage(<WorkbenchBar picker={<p>picker</p>} {...props} />);
}

describe("WorkbenchBar", () => {
  it("leads with the wordmark, home, then the picker and mode switch", async () => {
    await renderBar({ modeSwitch: <p>mode</p> });
    expect(screen.getByRole("link", { name: "TarkovGunsmith" })).toHaveAttribute("href", "/");
    expect(screen.getByText("picker")).toBeInTheDocument();
    expect(screen.getByText("mode")).toBeInTheDocument();
  });
});
