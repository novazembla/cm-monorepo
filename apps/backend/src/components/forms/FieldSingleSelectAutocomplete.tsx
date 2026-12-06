import { useState, useEffect, useMemo, useRef } from "react";
import type { DocumentNode } from "@apollo/client";
import { useLazyQuery } from "@apollo/client/react";
import { useFormContext } from "react-hook-form";

import {
  Box,
  Combobox,
  Highlight,
  IconButton,
  createListCollection,
  VisuallyHidden,
  Field,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { RiCloseFill } from "react-icons/ri";

import { useDebouncedCallback } from "~/hooks/useDebouncedCallback";
import { getMultilangValue } from "~/utils";
import { FieldErrorMessage, flattenErrors } from ".";

export interface FieldSingleSelectAutocompleteItem {
  label: string;
  id: number;
}

export interface FieldSingleSelectAutocompleteSettings {
  placeholder?: string;
  hideLabel?: boolean;
  onItemChange?: (item: FieldSingleSelectAutocompleteItem | undefined) => void;
  // a row that was just added shows no error until its form is submitted or the editor chooses an item
  hideError?: boolean;
}

type SearchResultRow = { id: number; title: Record<string, string> | string };

// the answer holds one page of rows under the data key, with its total count next to them
type SearchResult = Record<string, Record<string, unknown>>;

export const FieldSingleSelectAutocomplete = ({
  settings,
  item,
  id,
  label,
  name,
  isRequired,
  isDisabled,
  resultItemToString = (item: FieldSingleSelectAutocompleteItem) =>
    item?.label ?? String(item?.id),
  searchQueryGQL,
  searchQueryDataKey,
}: {
  settings?: FieldSingleSelectAutocompleteSettings;
  item?: FieldSingleSelectAutocompleteItem | undefined;
  id: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  label: string;
  name: string;
  resultItemToString?: (item: FieldSingleSelectAutocompleteItem) => string;
  searchQueryGQL: DocumentNode;
  searchQueryDataKey: string;
}) => {
  const { t } = useTranslation();

  const [inputValue, setInputValue] = useState("");
  const lastSearch = useRef("");
  const [currentItem, setCurrentItem] = useState<
    FieldSingleSelectAutocompleteItem | undefined
  >();

  const [findItems, { loading, data, error }] = useLazyQuery<SearchResult>(
    searchQueryGQL,
    {
      fetchPolicy: "no-cache",
    }
  );

  const {
    formState: { errors },
    register,
    watch,
    setValue,
    getFieldState,
    trigger,
  } = useFormContext();

  const findItemsButChill = useDebouncedCallback((text: string) => {
    if (lastSearch.current === text) return;
    lastSearch.current = text;
    findItems({
      variables: {
        where: {
          fullText: {
            contains: text,
            mode: "insensitive",
          },
        },
      },
    });
  }, 350);

  const searchResult = useMemo(() => {
    let result: FieldSingleSelectAutocompleteItem[] = [];
    if (
      data &&
      searchQueryDataKey in data &&
      searchQueryDataKey in data[searchQueryDataKey] &&
      ((data[searchQueryDataKey]?.totalCount as number | undefined) ?? 0) > 0
    ) {
      result = (
        data[searchQueryDataKey][searchQueryDataKey] as SearchResultRow[]
      ).map((item) => ({
        id: item.id,
        label: getMultilangValue(item.title),
      }));

      result.sort(
        (
          item: FieldSingleSelectAutocompleteItem,
          item2: FieldSingleSelectAutocompleteItem
        ) => {
          if (item.label < item2.label) {
            return -1;
          }
          if (item.label > item2.label) {
            return 1;
          }
          return 0;
        }
      );
    }
    return result;
  }, [data, searchQueryDataKey]);

  const latestItemToString = useRef(resultItemToString);
  useEffect(() => {
    latestItemToString.current = resultItemToString;
  });

  const collection = useMemo(
    () =>
      createListCollection({
        items: searchResult,
        itemToString: (item) => latestItemToString.current(item),
        itemToValue: (item) => String(item.id),
      }),
    [searchResult]
  );

  const showList = inputValue.length > 2 && !!(loading || error || data);

  // Takes the initial item once: in development React runs mount effects
  // twice, and a second run would overwrite the value the form was reset to.
  const hasTakenInitialItem = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the initial item is taken once on mount
  useEffect(() => {
    if (hasTakenInitialItem.current) return;
    hasTakenInitialItem.current = true;
    setCurrentItem(item);
    setValue(name, item, {
      shouldDirty: false,
    });
  }, []);

  const currentValue = watch(name);
  useEffect(() => {
    if (!currentValue && currentItem) {
      setCurrentItem(undefined);
      setInputValue("");
    }
  }, [currentValue, currentItem]);

  const flattenedErrors = flattenErrors(errors);
  const errorMessage = settings?.hideError
    ? undefined
    : flattenedErrors[name]?.message;

  return (
    <Field.Root
      id={id}
      invalid={!!errorMessage}
      required={!!isRequired}
      disabled={!!isDisabled}
    >
      {settings?.hideLabel ? (
        <VisuallyHidden>
          <Field.Label htmlFor={id} mb="0.5">
            {label}
            <Field.RequiredIndicator />
          </Field.Label>
        </VisuallyHidden>
      ) : (
        <Field.Label htmlFor={id} mb="0.5">
          {label}
          <Field.RequiredIndicator />
        </Field.Label>
      )}

      {currentItem?.id && (
        <Box>
          <Box
            position="relative"
            border="1px solid"
            borderColor="gray.400"
            borderRadius="md"
          >
            <Box
              h="48px"
              pl="4"
              pr="80px"
              overflow="hidden"
              textOverflow="ellipsis"
              w="100%"
              lineHeight="48px"
              color="gray.600"
            >
              {currentItem.label}
            </Box>
            <IconButton
              position="absolute"
              right="1"
              top="1"
              variant="outline"
              onClick={() => {
                setCurrentItem(undefined);
                setValue(name, undefined, { shouldDirty: true });
                if (typeof settings?.onItemChange === "function")
                  settings?.onItemChange.call(null, undefined);
                setInputValue("");
              }}
              borderColor="gray.400"
              color="gray.800"
              fontSize="lg"
              h="38px"
              w="30px"
              minW="38px"
              p="0"
              aria-label={t(
                "forms.select.autocomplete.clearselection",
                "Clear selected element"
              )}
            >
              <RiCloseFill />
            </IconButton>
          </Box>
        </Box>
      )}

      <Box
        h={currentItem?.id ? 0 : undefined}
        overflow={currentItem?.id ? "hidden" : undefined}
      >
        <Combobox.Root
          collection={collection}
          inputValue={inputValue}
          value={currentItem?.id ? [String(currentItem.id)] : []}
          openOnClick={false}
          selectionBehavior="clear"
          positioning={{ sameWidth: true, gutter: 8 }}
          onInputValueChange={(details) => {
            setInputValue(details.inputValue);
            if (details.reason !== "input-change") return;
            if (details.inputValue.length > 2)
              findItemsButChill(details.inputValue);
            else findItemsButChill.cancel();
          }}
          onValueChange={(details) => {
            const selected = details.items[0];
            if (!selected) return;
            setCurrentItem(selected);
            setValue(name, selected.id, { shouldDirty: true });

            if (typeof settings?.onItemChange === "function")
              settings?.onItemChange.call(null, selected);

            // a message from an earlier refusal goes away as soon as the choice makes the field valid
            if (getFieldState(name).error) void trigger(name);
          }}
        >
          <Combobox.Control>
            <Combobox.Input
              placeholder={settings?.placeholder ?? ""}
              h="50px"
            />
          </Combobox.Control>
          <Combobox.Positioner zIndex={1000}>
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
                    key={item.id}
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
                        {item.label}
                      </Highlight>
                    </Combobox.ItemText>
                  </Combobox.Item>
                ))}

              {showList && !loading && (searchResult.length === 0 || error) && (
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
      </Box>

      <input
        {...{ valid: !errorMessage ? "valid" : undefined }}
        type="hidden"
        defaultValue={currentItem?.id}
        {...register(name, {
          required: isRequired,
        })}
      />
      <FieldErrorMessage error={errorMessage} />
    </Field.Root>
  );
};
