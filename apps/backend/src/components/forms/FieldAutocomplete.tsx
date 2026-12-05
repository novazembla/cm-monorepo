import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DocumentNode } from "@apollo/client";
import { useLazyQuery } from "@apollo/client/react";
import {
  Box,
  Combobox,
  Highlight,
  createListCollection,
  VisuallyHidden,
  Field,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { useDebouncedCallback } from "~/hooks/useDebouncedCallback";

export interface FieldAutocompleteItem {
  title: string;
  lat: number;
  lng: number;
  distance: number;
}

export interface FieldAutocompleteSettings {
  placeholder?: string;
  debounceInterval?: number;
  minimumLength?: number;
}

export const FieldAutocomplete = <TData,>({
  settings,
  id,
  label,
  onItemSelect,
  createSearchVariables,
  processSearchResult,
  resultItemToString,
  searchQueryGQL,
}: {
  settings?: FieldAutocompleteSettings;
  id: string;
  label: string;
  name: string;
  onItemSelect: (item: FieldAutocompleteItem) => void;
  createSearchVariables: (value: string) => Record<string, unknown>;
  processSearchResult: (data: TData) => FieldAutocompleteItem[];
  resultItemToString: (item: FieldAutocompleteItem) => string;
  searchQueryGQL: DocumentNode;
}) => {
  const { t } = useTranslation();

  const [inputValue, setInputValue] = useState("");
  const lastSearch = useRef("");

  const [findItems, { loading, data, error }] = useLazyQuery<TData>(
    searchQueryGQL,
    {
      fetchPolicy: "no-cache",
    }
  );

  const minLength = settings?.minimumLength ? settings?.minimumLength - 1 : 2;

  const findItemsButChill = useDebouncedCallback((text: string) => {
    if (lastSearch.current === text) return;
    lastSearch.current = text;
    findItems({
      variables: createSearchVariables(text),
    });
  }, settings?.debounceInterval ?? 350);

  // The query result is turned into a collection once per result, not once per render.
  const latest = useRef({ processSearchResult, resultItemToString });
  useLayoutEffect(() => {
    latest.current = { processSearchResult, resultItemToString };
  });

  const collection = useMemo(
    () =>
      createListCollection({
        items: data ? latest.current.processSearchResult(data) : [],
        itemToString: (item) => latest.current.resultItemToString(item),
        itemToValue: (item) => `${item.title}|${item.lat}|${item.lng}`,
      }),
    [data]
  );

  const showList =
    inputValue.length > minLength && !!(loading || error || data);

  return (
    <Field.Root id={id}>
      <VisuallyHidden>
        <Field.Label htmlFor={id} mb="0.5">
          {label}
        </Field.Label>
      </VisuallyHidden>

      <Combobox.Root
        collection={collection}
        inputValue={inputValue}
        value={[]}
        selectionBehavior="clear"
        openOnClick={false}
        positioning={{ sameWidth: true, gutter: 8 }}
        onInputValueChange={(details) => {
          setInputValue(details.inputValue);
          if (details.reason !== "input-change") return;
          if (details.inputValue.length > minLength)
            findItemsButChill(details.inputValue);
          else findItemsButChill.cancel();
        }}
        onValueChange={(details) => {
          const selected = details.items[0];
          if (!selected) return;
          if (typeof onItemSelect === "function")
            onItemSelect.call(null, selected);
          setInputValue("");
        }}
      >
        <Combobox.Control>
          <Combobox.Input placeholder={settings?.placeholder ?? ""} />
        </Combobox.Control>
        <Combobox.Positioner zIndex={1001}>
          <Combobox.Content
            display="block"
            p="0"
            m="0"
            bg="#fff"
            borderRadius="md"
            borderColor="gray.400"
            borderWidth={showList ? "1px" : 0}
            boxShadow="none"
            maxH="310px"
            overflowY="auto"
            css={{ "&[data-empty]": { opacity: 1 } }}
          >
            {showList &&
              !loading &&
              data &&
              collection.items.map((item) => (
                <Combobox.Item
                  key={`${item.title}|${item.lat}|${item.lng}`}
                  item={item}
                  m="1"
                  px="2"
                  py="0"
                  h="42px"
                  lineHeight="42px"
                  borderRadius="md"
                  _highlighted={{ bg: "gray.200" }}
                >
                  <Combobox.ItemText
                    display="block"
                    overflow="hidden"
                    textOverflow="ellipsis"
                    w="100%"
                    whiteSpace="nowrap"
                  >
                    <Highlight
                      query={inputValue}
                      ignoreCase
                      matchAll
                      styles={{ bg: "wine.100" }}
                    >
                      {item.title}
                    </Highlight>
                  </Combobox.ItemText>
                </Combobox.Item>
              ))}

            {showList &&
              ((data && collection.items.length === 0) || error) &&
              !loading &&
              inputValue.length > 2 && (
                <Box m="1" px="2" h="42px" lineHeight="42px">
                  {t(
                    "forms.select.autocomplete.search.notfound",
                    "Nothing found"
                  )}
                </Box>
              )}

            {showList && loading && (
              <Box m="1" px="2" h="42px" lineHeight="42px">
                {t(
                  "forms.select.autocomplete.search.loading",
                  "Serching the database"
                )}
              </Box>
            )}
          </Combobox.Content>
        </Combobox.Positioner>
      </Combobox.Root>
    </Field.Root>
  );
};
