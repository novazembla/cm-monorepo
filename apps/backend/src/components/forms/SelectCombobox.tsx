import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Combobox,
  createListCollection,
  useFilter,
} from "@chakra-ui/react";

const FILTER_OPTIONS = { sensitivity: "base" } as const;

// the list keys are never empty, because the list ignores an empty value for the keyboard
const keyOf = (value: string | number) => `v:${value}`;

export interface SelectComboboxOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

// A select with a fixed list of options: the user picks one, or types to narrow the list down.
export const SelectCombobox = ({
  id,
  options,
  value,
  defaultValue,
  placeholder,
  disabled,
  onChange,
  onBlur,
}: {
  id?: string;
  options: SelectComboboxOption[];
  /** set: the selection follows this value; not set: the component keeps its own selection */
  value?: string | number;
  defaultValue?: string | number;
  placeholder?: string;
  disabled?: boolean;
  onChange: (value: string | number) => void;
  onBlur?: () => void;
}) => {
  const { contains } = useFilter(FILTER_OPTIONS);

  // the callers build the options on every render; the list only changes when they differ
  const optionsRef = useRef(options);
  if (JSON.stringify(optionsRef.current) !== JSON.stringify(options))
    optionsRef.current = options;
  const stableOptions = optionsRef.current;

  const [ownValue, setOwnValue] = useState(defaultValue);
  const selected = value !== undefined ? value : ownValue;
  const selectedOption = stableOptions.find((o) => o.value === selected);
  const selectedLabel = selectedOption?.label ?? "";

  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [inputValue, setInputValue] = useState(selectedLabel);

  // the text shows the selected option, also when the form changes the value
  useEffect(() => {
    setInputValue(selectedLabel);
    setQuery("");
  }, [selectedLabel]);

  // the list holds the options that match the typed text, so the keyboard keys act on what is shown
  const collection = useMemo(
    () =>
      createListCollection({
        items: stableOptions
          .filter((o) => !query || contains(o.label, query))
          .map((o) => ({ ...o, key: keyOf(o.value) })),
        itemToString: (item) => item.label,
        itemToValue: (item) => item.key,
        isItemDisabled: (item) => !!item.disabled,
      }),
    [stableOptions, query, contains]
  );

  // a list that opens shows the chosen option highlighted, or the first one that can be chosen
  const openList = () => {
    const chosen = collection.items.find(
      (item) => item.value === selected && !item.disabled
    );
    const first = chosen ?? collection.items.find((item) => !item.disabled);
    setHighlighted(first?.key ?? null);
    setOpen(true);
  };

  // the list is scrolled into view, and so is the highlighted option inside it
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      contentRef.current?.scrollIntoView({ block: "nearest" });
      contentRef.current
        ?.querySelector("[data-highlighted]")
        ?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, highlighted]);

  return (
    <Combobox.Root
      collection={collection}
      value={selectedOption ? [keyOf(selectedOption.value)] : []}
      inputValue={inputValue}
      inputBehavior="autohighlight"
      openOnClick
      open={open}
      onOpenChange={(details) => {
        if (details.open) openList();
        else setOpen(false);
      }}
      highlightedValue={highlighted}
      onHighlightChange={(details) => setHighlighted(details.highlightedValue)}
      css={{
        "--combobox-input-padding-x": "spacing.2.5",
        "--combobox-indicator-size": "20px",
      }}
      lazyMount
      unmountOnExit
      allowCustomValue={false}
      disabled={disabled}
      ids={id ? { input: id } : undefined}
      positioning={{
        sameWidth: true,
        gutter: 8,
        placement: "bottom-start",
        flip: false,
      }}
      onInputValueChange={(details) => {
        setInputValue(details.inputValue);
        setQuery(details.reason === "input-change" ? details.inputValue : "");
      }}
      onValueChange={(details) => {
        const item = details.items[0];
        if (!item) return;
        setOwnValue(item.value);
        onChange(item.value);
      }}
    >
      <Combobox.Control
        css={{ "&:focus-within [data-part=trigger]": { color: "#666" } }}
      >
        <Combobox.Input
          placeholder={placeholder}
          // opens on the press, as the old select did: a message that appears between press and release moves the field away from the pointer
          onMouseDown={(event) => {
            if (event.button === 0 && !disabled) openList();
          }}
          // the shown label is selected, so typing replaces it as in the old select
          onFocus={(event) => event.currentTarget.select()}
          onClick={(event) => event.currentTarget.select()}
          // the width of the field follows its container, not the default width of a text input
          // the old select was 40px high in a form and 38px in a table cell
          w="0"
          minW="100%"
          h="40px"
          minH="40px"
          css={{ "td &": { height: "38px", minHeight: "38px" } }}
          _focusVisible={{
            outline: "none",
            borderColor: "gray.400",
            boxShadow: "0 0 0 1px {colors.gray.400}",
          }}
          _invalid={{ borderColor: "gray.400", boxShadow: "none" }}
          _disabled={{
            opacity: 1,
            bg: "#f2f2f2",
            borderColor: "#e6e6e6",
            color: "#999",
          }}
          onBlur={() => {
            // text that was typed but not chosen goes back to the chosen option
            setInputValue(selectedLabel);
            setQuery("");
            onBlur?.();
          }}
        />
        <Combobox.IndicatorGroup px="0" gap="0">
          <Box w="1px" alignSelf="stretch" my="2" bg="#ccc" />
          <Combobox.Trigger w="38px" color="#ccc" />
        </Combobox.IndicatorGroup>
      </Combobox.Control>
      <Combobox.Positioner zIndex={1001}>
        <Combobox.Content
          ref={contentRef}
          py="1"
          px="0"
          bg="#fff"
          borderRadius="md"
          borderColor="gray.400"
          // as high as the window leaves room for, but never lower than 160px: then the page scrolls to show it
          maxH="max(min(300px, var(--available-height)), 160px)"
          overflowY="auto"
        >
          {collection.items.map((item) => (
            <Combobox.Item
              key={item.key}
              item={item}
              px="3"
              py="0"
              h="42px"
              lineHeight="42px"
              _highlighted={{ bg: "wine.100" }}
              _selected={{ bg: "gray.400", color: "#fff" }}
              _disabled={{ opacity: 0.4 }}
            >
              <Combobox.ItemText>{item.label}</Combobox.ItemText>
            </Combobox.Item>
          ))}
          {collection.items.length === 0 && (
            <Box px="3" py="2" color="gray.500" textAlign="center">
              No options
            </Box>
          )}
        </Combobox.Content>
      </Combobox.Positioner>
    </Combobox.Root>
  );
};
