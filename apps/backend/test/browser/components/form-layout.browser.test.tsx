/**
 * Layout rules of the app theme that the Chakra 2 move broke and the owner's visual review found
 * (screenshots `e2e/tests/visual/*`): at the 1280 px test viewport the two-column field rows keep
 * their 24 px gap (the theme's breakpoints must resolve `useBreakpointValue`), the switch label
 * keeps a normal line height (centred next to the track), and field error texts inherit the
 * app's line height instead of Chakra 2's "normal".
 */
import { describe, expect, it } from "vitest";
import { Field, Switch, useBreakpointValue } from "@chakra-ui/react";
import { TwoColFieldRow } from "~/components/forms/TwoColFieldRow";
import { renderWithProviders } from "../../support/render";

// Chakra types the keys of an inline breakpoint object by its default names, so the app's `t` goes through a constant.
const PROBE_VALUES = { base: "base", t: "tablet" };

const BreakpointProbe = () => (
  <span data-testid="bp">{String(useBreakpointValue(PROBE_VALUES))}</span>
);

describe("form layout under the app theme", () => {
  it("useBreakpointValue resolves the tablet value at a 1280 px viewport", () => {
    const r = renderWithProviders(<BreakpointProbe />);
    expect(r.getByTestId("bp").textContent).toBe("tablet");
  });

  it("a two-column field row has a 24 px gap between its columns", () => {
    const r = renderWithProviders(
      <TwoColFieldRow>
        <div data-testid="a">a</div>
        <div data-testid="b">b</div>
      </TwoColFieldRow>
    );
    const grid = r.getByTestId("a").parentElement as HTMLElement;
    expect(getComputedStyle(grid).columnGap).toBe("24px");
    const gap =
      r.getByTestId("b").getBoundingClientRect().left -
      r.getByTestId("a").getBoundingClientRect().right;
    expect(gap).toBe(24);
  });

  it("the switch root has a normal line height, so its label is not squashed", () => {
    const r = renderWithProviders(
      <Switch.Root data-testid="sw">
        <Switch.HiddenInput />
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
        <Switch.Label>Label</Switch.Label>
      </Switch.Root>
    );
    expect(getComputedStyle(r.getByTestId("sw")).lineHeight).not.toBe("0px");
    expect(r.getByText("Label").getBoundingClientRect().height).toBeGreaterThan(
      10
    );
  });

  it("a field error text inherits the line height of its form control", () => {
    const r = renderWithProviders(
      <Field.Root invalid data-testid="fc">
        <Field.ErrorText>Required</Field.ErrorText>
      </Field.Root>
    );
    // the app's line height is unitless ("tall", 1.625), so compare line height per font size
    const ratio = (el: HTMLElement) =>
      parseFloat(getComputedStyle(el).lineHeight) /
      parseFloat(getComputedStyle(el).fontSize);
    expect(ratio(r.getByText("Required"))).toBeCloseTo(
      ratio(r.getByTestId("fc")),
      3
    );
  });
});
