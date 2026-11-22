import { expect, test } from "@playwright/test";

const primaryCombobox = (page) => page.getByTestId("primary-combobox");

test.describe("Combobox", () => {
    test.beforeEach(async ({ page }) => {
        await page.goto("/components/combobox");
        await page.waitForSelector("main", { state: "visible" });
    });

    test("should open on focus and filter options as user types", async ({ page }) => {
        const preview = primaryCombobox(page);
        const input = preview.locator('[role="combobox"]');
        const listbox = preview.locator('[role="listbox"]');

        await input.focus();
        await expect(listbox).toHaveClass(/open/);
        await input.fill("Banana");

        await expect(preview.locator('[role="option"]').filter({ hasText: "Banana" })).toBeVisible();
        await expect(preview.locator('[role="option"]').filter({ hasText: "Apple" })).toBeHidden();
    });

    test("should select an option on click and close the dropdown", async ({ page }) => {
        const preview = primaryCombobox(page);
        const input = preview.locator('[role="combobox"]');
        const listbox = preview.locator('[role="listbox"]');

        await input.click();
        await expect(listbox).toHaveClass(/open/);
        await preview.locator('[role="option"]').filter({ hasText: "Apple" }).click();

        await expect(input).toHaveValue("Apple");
        await expect(listbox).not.toHaveClass(/open/);
    });

    test("should navigate options and select with the keyboard", async ({ page }) => {
        const preview = primaryCombobox(page);
        const input = preview.locator('[role="combobox"]');
        const listbox = preview.locator('[role="listbox"]');

        await input.focus();
        await page.keyboard.press("ArrowDown");
        await expect(preview.locator('[role="option"].active')).toContainText("Apple");
        await page.keyboard.press("ArrowDown");
        await expect(preview.locator('[role="option"].active')).toContainText("Banana");
        await page.keyboard.press("Enter");

        await expect(input).toHaveValue("Banana");
        await expect(listbox).not.toHaveClass(/open/);
    });

    test("should close and blur the input on Escape", async ({ page }) => {
        const preview = primaryCombobox(page);
        const input = preview.locator('[role="combobox"]');
        const listbox = preview.locator('[role="listbox"]');

        await input.focus();
        await page.keyboard.press("Escape");

        await expect(listbox).not.toHaveClass(/open/);
        await expect(input).not.toBeFocused();
    });

    test("should give each combobox a unique listbox id", async ({ page }) => {
        const preview = page.locator("main [data-name='preview']");
        const roots = preview.locator("el-combobox");
        const listboxes = roots.locator('[role="listbox"]');
        const firstId = await listboxes.nth(0).getAttribute("id");
        const secondId = await listboxes.nth(1).getAttribute("id");

        expect(firstId).toBeTruthy();
        expect(secondId).toBeTruthy();
        expect(firstId).not.toBe(secondId);
        await expect(roots.nth(0).locator('[role="combobox"]')).toHaveAttribute("aria-controls", firstId);
        await expect(roots.nth(1).locator('[role="combobox"]')).toHaveAttribute("aria-controls", secondId);

        const controlsOwnListbox = await roots.evaluateAll((elements) =>
            elements.map((element) => {
                const input = element.querySelector('[role="combobox"]');
                const listbox = element.querySelector('[role="listbox"]');
                return document.getElementById(input?.getAttribute("aria-controls") || "") === listbox;
            }),
        );
        expect(controlsOwnListbox).toEqual([true, true]);
    });

    test("should navigate and select after reinsertion", async ({ page }) => {
        const preview = primaryCombobox(page);
        const root = preview.locator("el-combobox");
        const input = preview.locator('[role="combobox"]');
        const listbox = preview.locator('[role="listbox"]');

        await input.focus();
        await expect(listbox).toHaveClass(/open/);
        await page.keyboard.press("Escape");
        await expect(listbox).not.toHaveClass(/open/);

        await root.evaluate((element) => {
            const parent = element.parentElement;
            element.remove();
            parent?.append(element);
        });

        await input.focus();
        await expect(listbox).toHaveClass(/open/);
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
        await expect(input).toHaveValue("Apple");
        await expect(listbox).not.toHaveClass(/open/);
    });

    test("should show no-results when nothing matches", async ({ page }) => {
        const preview = primaryCombobox(page);
        const input = preview.locator('[role="combobox"]');
        const listbox = preview.locator('[role="listbox"]');
        const emptyMsg = preview.locator(".combobox-empty");

        await input.click();
        await expect(listbox).toHaveClass(/open/);
        await input.fill("zzzzz");

        await expect(emptyMsg).toBeVisible();
        await expect(emptyMsg).toHaveText("No results found.");
    });
});
