import {
  type ChangeEventHandler,
  type ChangeEvent,
  type MouseEventHandler,
  useRef,
  useState,
  useEffect,
} from "react";
import { useFormContext } from "react-hook-form";

import { Input, InputGroup, IconButton, Field } from "@chakra-ui/react";

import { useTranslation } from "react-i18next";
import { HiOutlineEyeOff, HiOutlineEye } from "react-icons/hi";

import { FieldErrorMessage, flattenErrors } from ".";

export interface FieldInputSettings {
  onChange?: ChangeEventHandler;
  rows?: number;
  required?: boolean;
  autoComplete?: string;
  name?: string;
  type?: string;
  className?: string;
  placeholder?: string;
  defaultValue?: string | number;
  valid?: boolean;
  autoResize?: {
    min: number;
    max: number;
  };
}

export const FieldInput = ({
  settings,
  id,
  label,
  name,
  type,
  isRequired,
  isDisabled,
}: {
  settings?: FieldInputSettings;
  id: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  label: string;
  name: string;
  type: string;
}) => {
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const [revealFlag, setRevealFlag] = useState(false);
  const { t } = useTranslation();

  const {
    formState: { errors },
    register,
    setValue,
  } = useFormContext();

  const fieldProps: FieldInputSettings = {
    name: name,
    type: type,
  };

  fieldProps.rows = settings?.rows ?? undefined;

  if (settings?.defaultValue) fieldProps.defaultValue = settings?.defaultValue;

  fieldProps.className = settings?.className ?? undefined;

  fieldProps.autoComplete = settings?.autoComplete ?? undefined;

  fieldProps.placeholder = settings?.placeholder ?? undefined;

  const flattenedErrors = flattenErrors(errors);

  if (flattenedErrors[name]?.message) fieldProps.valid = undefined;

  const onChangeHandler: ChangeEventHandler = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    settings?.onChange?.call(null, event);

    if (settings?.autoResize) {
      (event.target as HTMLInputElement).style.height = "";
      (event.target as HTMLInputElement).style.height = `${Math.max(
        settings?.autoResize ? settings?.autoResize.min : 0,
        Math.min(
          settings?.autoResize ? settings?.autoResize.min : 1000,
          (event.target as HTMLInputElement).scrollHeight
        )
      )}px`;
    }
  };

  fieldProps.type = revealFlag ? "text" : fieldProps.type;

  const visibilityClickEvent: MouseEventHandler<HTMLButtonElement> = () =>
    // event: MouseEvent
    {
      setRevealFlag((flag) => !flag);
      fieldRef?.current?.focus();
    };

  const { ref, onBlur, onChange } = register(id, { required: isRequired });

  let input = (
    <Input
      name={name}
      onBlur={(event) => {
        // the form validates in the background; the handler does not wait for it
        void onBlur(event);
        onChangeHandler(event);
      }}
      onChange={(event) => {
        // the form validates in the background; the handler does not wait for it
        void onChange(event);
        onChangeHandler(event);
      }}
      {...fieldProps}
      ref={(e: HTMLInputElement) => {
        ref(e);
        fieldRef.current = e; // you can still assign to ref
      }}
    />
  );

  // browser auto fill and form initation might be at the wrong times
  // if this happens the "hook forms" does not register the auto filled
  // value and the field does not validate successfully despite being
  // (visibly) filled.
  useEffect(() => {
    let counter = 0;
    const interval = setInterval(() => {
      if (fieldRef.current?.value) {
        setValue(name, fieldRef.current.value);
        clearInterval(interval);
      }
      if (counter > 6) {
        clearInterval(interval);
      }
      counter += 1;
    }, 100);

    return () => {
      clearInterval(interval);
    };
  }, [name, setValue]);

  if (type === "password") {
    input = (
      <InputGroup
        endElement={
          <IconButton
            border="1px solid"
            borderColor="gray.300"
            colorPalette="gray"
            color="gray.800"
            aria-label={
              revealFlag
                ? t("ui.button.label.hide", "Hide")
                : t("ui.button.label.show", "Show")
            }
            size="sm"
            onClick={visibilityClickEvent}
            h="1.75rem"
            w="1.75rem"
            lineHeight="1.75rem"
            fontSize="1.25rem"
            minW="1.75rem"
          >
            {revealFlag ? <HiOutlineEyeOff /> : <HiOutlineEye />}
          </IconButton>
        }
        endElementProps={{ w: "2.5rem", pe: "1.5" }}
      >
        {input}
      </InputGroup>
    );
  }

  return (
    <Field.Root
      id={id}
      invalid={!!flattenedErrors[name]?.message}
      required={!!isRequired}
      disabled={!!isDisabled}
    >
      <Field.Label htmlFor={id} mb="0.5">
        {label}
        <Field.RequiredIndicator />
      </Field.Label>
      {input}
      <FieldErrorMessage error={flattenedErrors[name]?.message} />
    </Field.Root>
  );
};
