import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Select,
  createListCollection,
  useFieldContext,
  useSelect,
} from "@chakra-ui/react";

// the list keys are never empty, because the list ignores an empty value for the keyboard
const keyOf = (value: string | number) => `v:${value}`;

export interface SelectListOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

// A select with a short fixed list of options: the user picks one, or types a letter to jump to
// the option that starts with it. There is no text input. Disabled options can not be chosen.
export const SelectList = ({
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
  options: SelectListOption[];
  /** set: the selection follows this value; not set: the component keeps its own selection */
  value?: string | number;
  defaultValue?: string | number;
  placeholder?: string;
  disabled?: boolean;
  onChange: (value: string | number) => void;
  onBlur?: () => void;
}) => {
  const field = useFieldContext();

  // the callers build the options on every render; the list only changes when they differ
  const optionsRef = useRef(options);
  if (JSON.stringify(optionsRef.current) !== JSON.stringify(options))
    optionsRef.current = options;
  const stableOptions = optionsRef.current;

  const [ownValue, setOwnValue] = useState(defaultValue);
  const selected = value !== undefined ? value : ownValue;
  const selectedOption = stableOptions.find((o) => o.value === selected);

  const collection = useMemo(
    () =>
      createListCollection({
        items: stableOptions.map((o) => ({ ...o, key: keyOf(o.value) })),
        itemToString: (item) => item.label,
        itemToValue: (item) => item.key,
        isItemDisabled: (item) => !!item.disabled,
      }),
    [stableOptions]
  );

  const contentRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // set by the press that opened the list, so that the click which follows does not close it again
  const openedByPress = useRef(false);

  const select = useSelect({
    collection,
    value: selectedOption ? [keyOf(selectedOption.value)] : [],
    disabled,
    // the trigger carries the field id, so the label of the field names it; the list has no
    // hidden select of its own (the form keeps its own hidden input), so no id is given to one
    ids: { trigger: id, label: field?.ids.label },
    positioning: {
      sameWidth: true,
      gutter: 8,
      placement: "bottom-start",
      flip: false,
    },
    onValueChange: (details) => {
      const item = details.items[0];
      // an option that can not be chosen is never taken, whatever way it was reached
      if (!item || item.disabled) return;
      setOwnValue(item.value);
      onChange(item.value);
    },
    onHighlightChange: (details) => {
      if (details.highlightedItem?.disabled) select.clearHighlightValue();
    },
  });

  // the list is scrolled into view, and so is the highlighted option inside it
  const { open, highlightedValue } = select;
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      contentRef.current?.scrollIntoView({ block: "nearest" });
      contentRef.current
        ?.querySelector("[data-highlighted]")
        ?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, highlightedValue]);

  // opens on the press, as the old select did: a message that appears between press and release
  // moves the field away from the pointer
  const openOnPress = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || disabled || select.open) return;
    openedByPress.current = true;
    select.setOpen(true);
    const chosen = collection.items.find(
      (item) => item.value === selected && !item.disabled
    );
    const first = chosen ?? collection.items.find((item) => !item.disabled);
    if (first) select.setHighlightValue(first.key);
  };

  const leave = (event: React.FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (
      next &&
      (triggerRef.current?.contains(next) || contentRef.current?.contains(next))
    )
      return;
    onBlur?.();
  };

  return (
    <Select.RootProvider
      value={select}
      lazyMount
      unmountOnExit
      css={{ "--select-trigger-height": "40px" }}
    >
      <Select.Control
        css={{ "&:focus-within [data-part=indicator]": { color: "#666" } }}
      >
        <Select.Trigger
          ref={triggerRef}
          onMouseDown={openOnPress}
          onClickCapture={(event) => {
            if (!openedByPress.current) return;
            openedByPress.current = false;
            event.stopPropagation();
          }}
          onBlur={leave}
          // the old select was 40px high in a form and 38px in a table cell
          h="40px"
          minH="40px"
          css={{ "td &": { height: "38px", minHeight: "38px" } }}
          _focus={{
            outline: "none",
            borderColor: "gray.400",
            boxShadow: "0 0 0 1px {colors.gray.400}",
          }}
          _open={{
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
          ps="2.5"
          pe="40px"
        >
          <Select.ValueText
            placeholder={placeholder}
            maxW="100%"
            css={{
              "[data-placeholder-shown] > &": { color: "{colors.gray.400}" },
            }}
          />
        </Select.Trigger>
        <Select.IndicatorGroup px="0" gap="0" opacity={disabled ? 0.5 : 1}>
          <Box w="1px" alignSelf="stretch" my="2" bg="#ccc" />
          <Select.Indicator
            w="38px"
            color="#ccc"
            _invalid={{ color: "#ccc" }}
            _disabled={{ color: "#ccc" }}
            css={{ "& svg": { width: "20px", height: "20px" } }}
          />
        </Select.IndicatorGroup>
      </Select.Control>
      <Select.Positioner zIndex={1001}>
        <Select.Content
          ref={contentRef}
          onBlur={leave}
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
            <Select.Item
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
              <Select.ItemText>{item.label}</Select.ItemText>
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Positioner>
    </Select.RootProvider>
  );
};
