import { createComponent, TestReactiveComponent } from "@tests/utils/test-helpers";
import { describe, expect, it } from "vitest";

describe("ReactiveComponent Style Bindings", () => {
    class StyleBindingComponent extends TestReactiveComponent {
        panelStyle!: string;
        clearableStyle!: string | null;

        constructor() {
            super();
            this.testSetState("panelStyle", "color: red; font-weight: bold");
        }
    }
    customElements.define("test-style-binding", StyleBindingComponent);

    it("applies the initial state string to el.style.cssText", () => {
        const { component, cleanup } = createComponent<StyleBindingComponent>(
            "test-style-binding",
            {},
            '<div $bind-style="panelStyle">Panel</div>',
        );
        const div = component.querySelector("div") as HTMLDivElement;

        expect(div.style.color).toBe("red");
        expect(div.style.fontWeight).toBe("bold");
        cleanup();
    });

    it("replaces the whole inline style on state updates", () => {
        const { component, cleanup } = createComponent<StyleBindingComponent>(
            "test-style-binding",
            {},
            '<div $bind-style="panelStyle">Panel</div>',
        );
        const div = component.querySelector("div") as HTMLDivElement;

        component.panelStyle = "color: blue";
        expect(div.style.color).toBe("blue");
        expect(div.style.fontWeight).toBe("", "previous declarations must be replaced, not kept");
        cleanup();
    });

    it("clears the inline style for null and undefined values", () => {
        const { component, cleanup } = createComponent<StyleBindingComponent>(
            "test-style-binding",
            {},
            '<div $bind-style="clearableStyle">Panel</div>',
        );
        const div = component.querySelector("div") as HTMLDivElement;

        component.testSetState("clearableStyle", "color: green");
        expect(div.style.color).toBe("green");

        component.clearableStyle = null;
        expect(div.style.cssText).toBe("");

        component.testSetState("clearableStyle", "margin: 1px");
        expect(div.style.margin).toBe("1px");

        component.testSetState("clearableStyle", undefined);
        expect(div.style.cssText).toBe("");
        cleanup();
    });
});
