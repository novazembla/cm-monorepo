/**
 * The selects with a short fixed list (components/forms/SelectList.tsx): Publish status, User role,
 * the type of a homepage highlight, the taxonomy mapping and the image crop position. They have no
 * text input: the trigger shows the chosen label and a letter jumps to the option that starts with it,
 * with the list closed or open. Options that can not be chosen are skipped by every way of choosing.
 * The Author select keeps its text input that narrows the list down.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { FormProvider, useForm } from "react-hook-form";
import { PublishStatus } from "@culturemap/core";
import { FieldPublishStatusSelect, FieldSelect } from "~/components/forms";
import { renderWithProviders } from "../../support/render";

const ROLE_OPTIONS = [
  { value: "user", label: "User" },
  { value: "contributor", label: "Contributor" },
  { value: "editor", label: "Editor" },
  { value: "administrator", label: "Administrator" },
];

const AUTHORS = [
  { value: 1, label: "Anna Adler" },
  { value: 2, label: "Berta Bauer" },
  { value: 3, label: "Carla Conrad" },
];

const Harness = ({
  status = PublishStatus.DRAFT,
}: {
  status?: PublishStatus;
}) => {
  const methods = useForm({
    defaultValues: { status, role: "user", author: 1 },
  });
  return (
    <FormProvider {...methods}>
      <form>
        <FieldPublishStatusSelect status={status} module="page" ownerId={3} />
        <FieldSelect
          id="role"
          name="role"
          label="User role"
          variant="select"
          options={ROLE_OPTIONS}
          settings={{ defaultValue: "user" }}
        />
        <FieldSelect
          id="author"
          name="author"
          label="Author"
          options={AUTHORS}
          settings={{ defaultValue: 1 }}
        />
        <output data-testid="state">
          {JSON.stringify({
            dirty: methods.formState.isDirty,
            status: methods.watch("status"),
            role: methods.watch("role"),
            author: methods.watch("author"),
          })}
        </output>
      </form>
    </FormProvider>
  );
};

const statusSelect = () =>
  page.getByRole("combobox", { name: "Publish status" });
const roleSelect = () => page.getByRole("combobox", { name: "User role" });
const authorSelect = () => page.getByRole("combobox", { name: "Author" });
const expectListClosed = () =>
  expect.poll(() => page.getByRole("option").elements().length).toBe(0);
const formState = () =>
  JSON.parse(page.getByTestId("state").element().textContent ?? "{}");

const render = (user: "editor" | "contributor", status?: PublishStatus) =>
  renderWithProviders(<Harness status={status} />, { user });

describe("SelectList: a select, not a text field", () => {
  it("the trigger shows the chosen label and is one combobox named by its label, without a text input", async () => {
    render("editor");
    await expect.element(roleSelect()).toHaveTextContent("User");
    await expect.element(statusSelect()).toHaveTextContent("Draft");
    expect(
      page.getByRole("combobox", { name: "User role" }).elements()
    ).toHaveLength(1);
    expect(roleSelect().element().tagName).toBe("BUTTON");
    expect(roleSelect().element().id).toBe("role");
    // the trigger is the only element with the field id and there is no second (hidden) select
    expect(document.querySelectorAll("#role")).toHaveLength(1);
    expect(document.querySelectorAll("select")).toHaveLength(0);
    expect(
      page.getByRole("textbox", { name: "User role" }).elements()
    ).toHaveLength(0);
  });

  it("a letter jumps to the option that starts with it with the list closed, and marks the form dirty", async () => {
    render("editor");
    expect(formState().dirty).toBe(false);

    roleSelect().element().focus();
    await userEvent.keyboard("e");
    await expect.element(roleSelect()).toHaveTextContent("Editor");
    expect(formState().role).toBe("editor");
    expect(formState().dirty).toBe(true);
  });

  it("a letter moves the highlight with the list open, Enter picks it, the list closes", async () => {
    render("editor");
    await roleSelect().click();
    await expect
      .element(page.getByRole("option", { name: "Administrator" }))
      .toBeVisible();

    await userEvent.keyboard("a");
    await expect
      .element(page.getByRole("option", { name: "Administrator" }))
      .toHaveAttribute("data-highlighted");
    await userEvent.keyboard("{Enter}");

    await expect.element(roleSelect()).toHaveTextContent("Administrator");
    await expectListClosed();
    expect(formState().role).toBe("administrator");
    expect(formState().dirty).toBe(true);
  });

  it("opens with the keyboard, Escape closes without a change, Tab leaves", async () => {
    render("editor");
    roleSelect().element().focus();
    await userEvent.keyboard("{ArrowDown}");
    await expect
      .element(page.getByRole("option", { name: "Editor" }))
      .toBeVisible();

    await userEvent.keyboard("{Escape}");
    await expectListClosed();
    await expect.element(roleSelect()).toHaveTextContent("User");
    expect(formState().dirty).toBe(false);

    await userEvent.keyboard("{Enter}");
    await expect
      .element(page.getByRole("option", { name: "Editor" }))
      .toBeVisible();
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).not.toBe(roleSelect().element());
  });

  it("a click on an option chooses it", async () => {
    render("editor");
    await roleSelect().click();
    await page
      .getByRole("option", { name: "Contributor", exact: true })
      .click();
    await expect.element(roleSelect()).toHaveTextContent("Contributor");
    expect(formState().role).toBe("contributor");
  });
});

describe("SelectList: options that can not be chosen", () => {
  it("a contributor can not reach Published or Rejected by typing, with the list closed", async () => {
    render("contributor");
    await expect.element(statusSelect()).toHaveTextContent("Draft");

    statusSelect().element().focus();
    await userEvent.keyboard("p");
    await userEvent.keyboard("r");
    await expect.element(statusSelect()).toHaveTextContent("Draft");
    expect(formState().status).not.toBe(PublishStatus.PUBLISHED);
    expect(formState().status).not.toBe(PublishStatus.REJECTED);
    expect(formState().dirty).toBe(false);
  });

  it("a contributor can not reach Published or Rejected by typing, with the list open", async () => {
    render("contributor");
    await statusSelect().click();
    await expect
      .element(page.getByRole("option", { name: "Published" }))
      .toBeVisible();

    await userEvent.keyboard("p");
    await expect
      .element(page.getByRole("option", { name: "Published" }))
      .not.toHaveAttribute("data-highlighted");
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("r");
    await userEvent.keyboard("{Enter}");

    await expect.element(statusSelect()).toHaveTextContent("Draft");
    expect(formState().status).not.toBe(PublishStatus.PUBLISHED);
    expect(formState().status).not.toBe(PublishStatus.REJECTED);
  });

  it("a click on a disabled option does nothing, and the arrow and end keys skip the disabled options", async () => {
    render("contributor");
    await statusSelect().click();
    await page
      .getByRole("option", { name: "Published" })
      .click({ force: true });
    await expect.element(statusSelect()).toHaveTextContent("Draft");
    expect(formState().status).not.toBe(PublishStatus.PUBLISHED);
    await userEvent.keyboard("{Escape}");

    statusSelect().element().focus();
    await userEvent.keyboard("{End}");
    await expect.element(statusSelect()).not.toHaveTextContent("Rejected");
    await expect.element(statusSelect()).not.toHaveTextContent("Published");
    await userEvent.keyboard("{Home}");
    await expect.element(statusSelect()).not.toHaveTextContent("Suggestion");
    expect(formState().status).not.toBe(PublishStatus.PUBLISHED);
    expect(formState().status).not.toBe(PublishStatus.REJECTED);
  });

  it("an editor reaches Published by typing", async () => {
    render("editor");
    statusSelect().element().focus();
    await userEvent.keyboard("p");
    await expect.element(statusSelect()).toHaveTextContent("Published");
    expect(formState().status).toBe(PublishStatus.PUBLISHED);
  });
});

describe("SelectCombobox stays a combobox where the list is long", () => {
  it("the Author select takes text and narrows the list down", async () => {
    render("editor");
    expect(authorSelect().element().tagName).toBe("INPUT");

    await authorSelect().click();
    await userEvent.fill(authorSelect(), "ber");
    await expect
      .element(page.getByRole("option", { name: "Berta Bauer" }))
      .toBeVisible();
    await expect
      .poll(
        () => page.getByRole("option", { name: "Anna Adler" }).elements().length
      )
      .toBe(0);
    await userEvent.keyboard("{Enter}");
    expect(formState().author).toBe(2);
  });
});
