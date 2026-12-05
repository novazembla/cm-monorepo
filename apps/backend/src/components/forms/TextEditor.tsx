import {
  useState,
  type MouseEventHandler,
  type FormEvent,
  useEffect,
  useRef,
} from "react";
import {
  Box,
  IconButton,
  HStack,
  Portal,
  Badge,
  VisuallyHidden,
  Input,
  Field,
} from "@chakra-ui/react";
import {
  useEditor,
  useEditorState,
  EditorContent,
  type Editor,
  type Content,
} from "@tiptap/react";
import {
  Dropcursor,
  Gapcursor,
  Placeholder,
  UndoRedo,
} from "@tiptap/extensions";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import Bold from "@tiptap/extension-bold";
import Link from "@tiptap/extension-link";
import Document from "@tiptap/extension-document";
import HardBreak from "@tiptap/extension-hard-break";

import Italic from "@tiptap/extension-italic";

import {
  RiTextWrap,
  RiLink,
  RiLinkUnlink,
  RiFormatClear,
  RiBold,
  RiItalic,
  RiArrowGoBackLine,
  RiArrowGoForwardLine,
  RiCheckFill,
  RiCloseFill,
  RiH2,
  RiH3,
  RiListOrdered,
  RiListUnordered,
} from "react-icons/ri";

import { VscMultipleWindows } from "react-icons/vsc";

import { useTranslation } from "react-i18next";

import { htmlToString } from "~/utils/htmlHelpers";

// import Blockquote, { BlockquoteOptions } from "@tiptap/extension-blockquote";
import { BulletList, ListItem, OrderedList } from "@tiptap/extension-list";
import Heading from "@tiptap/extension-heading";

export type TextEditorTypes = "full" | "basic" | "nomenu";

const EditorMenuBarButton = ({
  icon,
  isFlashing,
  label,
  isActive,
  isDisabled,

  onClick,
}: {
  icon: React.ReactElement;
  label: string;
  isFlashing?: boolean;
  isActive?: boolean;
  isDisabled?: boolean;

  onClick: MouseEventHandler<HTMLButtonElement>;
}) => (
  <IconButton
    color="black"
    variant="outline"
    size="sm"
    borderColor="gray.500"
    fontSize="xl"
    p="1"
    aria-label={label}
    title={label}
    onClick={onClick}
    data-active={isActive ? "" : undefined}
    disabled={isDisabled}
    css={
      isFlashing
        ? {
            bg: "var(--chakra-colors-red-500) !important",
          }
        : {}
    }
  >
    {icon}
  </IconButton>
);

const EditorMenuBarSeparator = () => (
  <Box h="20px" w="1px" bg="gray.300" mx="0" />
);

const EditorMenuBar = ({
  editor,
  type,
  name,
  editorIsFocussed,
}: {
  editor: Editor;
  type: TextEditorTypes;
  name: string;
  editorIsFocussed: boolean;
}) => {
  const [showLinkEditScreen, setShowLinkEditScreen] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const [newTabActive, setNewTabActive] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  // The host component does not re-render on editor transactions, so the
  // toolbar subscribes to the state it shows.
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      isH2: e.isActive("heading", { level: 2 }),
      isH3: e.isActive("heading", { level: 3 }),
      isBold: e.isActive("bold"),
      isItalic: e.isActive("italic"),
      isLink: e.isActive("link"),
      selectionEmpty: e.state.selection.empty,
    }),
  });

  const { t } = useTranslation();

  useEffect(() => {
    if (editorIsFocussed && showLinkEditScreen) {
      setShowLinkEditScreen(false);
    } else if (showLinkEditScreen) {
      if (inputRef?.current) inputRef?.current.focus();
    }
  }, [editorIsFocussed, showLinkEditScreen]);

  const save = t("editor.button.save", "Save");
  const cancel = t("editor.button.cancel", "Cancel");
  const newTab = t("editor.button.openInNewTabl", "Open link in new tab");
  const linkFieldId = `${name}_link_url`;

  const onLinkFormSubmit = (event?: FormEvent) => {
    if (event) event.preventDefault();

    if (linkValue.length < 1) {
      editor.chain().focus().unsetLink().run();
    } else {
      editor
        .chain()
        .focus()
        .extendMarkRange("link")
        .setLink({
          href: linkValue,
          target: newTabActive ? "_blank" : "_self",
        })
        .run();
    }

    setShowLinkEditScreen(false);
    setNewTabActive(false);
    return false;
  };

  return (
    <>
      {showLinkEditScreen && (
        <HStack className="menu-bar" gap="1" h="48px">
          <Field.Root id={linkFieldId} required={true}>
            <VisuallyHidden>
              <Field.Label htmlFor={linkFieldId} mb="0.5">
                {t("editor.link.label.url", "Url")}
                <Field.RequiredIndicator />
              </Field.Label>
            </VisuallyHidden>
            <Input
              defaultValue={linkValue}
              unstyled
              placeholder={t("editor.link.url", "https://...")}
              name={linkFieldId}
              id={linkFieldId}
              pl="1"
              ref={inputRef}
              onChange={(event) => setLinkValue(event?.target?.value ?? "")}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onLinkFormSubmit();
                }
              }}
            />
          </Field.Root>
          <EditorMenuBarButton
            icon={<VscMultipleWindows />}
            label={newTab}
            onClick={() => setNewTabActive(!newTabActive)}
            isActive={newTabActive}
          />
          <EditorMenuBarButton
            icon={<RiCloseFill />}
            label={cancel}
            onClick={() => setShowLinkEditScreen(false)}
          />
          <EditorMenuBarButton
            icon={<RiCheckFill />}
            label={save}
            onClick={() => {
              onLinkFormSubmit();
            }}
          />
        </HStack>
      )}
      {!showLinkEditScreen && (
        <HStack className="menu-bar" gap="1" h="48px">
          {type === "full" && (
            <>
              <EditorMenuBarButton
                icon={<RiH2 />}
                label={
                  state.isH2
                    ? t("editor.button.removeH2", "Remove H2 format")
                    : t("editor.button.addH2", "Format as H2")
                }
                onClick={() =>
                  editor.chain().focus().toggleHeading({ level: 2 }).run()
                }
                isActive={state.isH2}
              />
              <EditorMenuBarButton
                icon={<RiH3 />}
                label={
                  state.isH3
                    ? t("editor.button.removeH3", "Remove H3 format")
                    : t("editor.button.addH3", "Format as H3")
                }
                onClick={() =>
                  editor.chain().focus().toggleHeading({ level: 3 }).run()
                }
                isActive={state.isH3}
              />
            </>
          )}

          <EditorMenuBarButton
            icon={<RiBold />}
            label={
              state.isBold
                ? t("editor.button.unbold", "Remove bold text format")
                : t("editor.button.bold", "Format text bold")
            }
            onClick={() => editor.chain().focus().toggleBold().run()}
            isActive={state.isBold}
          />
          <EditorMenuBarButton
            icon={<RiItalic />}
            label={
              state.isItalic
                ? t("editor.button.unitalic", "Remove italic text format")
                : t("editor.button.italic", "Format text italic")
            }
            onClick={() => editor.chain().focus().toggleItalic().run()}
            isActive={state.isItalic}
          />

          <EditorMenuBarSeparator />

          {type === "full" && (
            <>
              <EditorMenuBarButton
                icon={<RiListOrdered />}
                label={t("editor.button.orderList", "Toggle ordered list")}
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
              />
              <EditorMenuBarButton
                icon={<RiListUnordered />}
                label={t("editor.button.bulletList", "Toggle bullet list")}
                onClick={() => editor.chain().focus().toggleBulletList().run()}
              />

              <EditorMenuBarSeparator />
            </>
          )}

          <EditorMenuBarButton
            icon={<RiTextWrap />}
            label={t("editor.button.addNewLine", "Add a new line")}
            onClick={() => editor.chain().focus().setHardBreak().run()}
          />

          <EditorMenuBarButton
            icon={<RiFormatClear />}
            label={t("editor.button.clearFormatting", "Clear Formatting")}
            onClick={() => {
              editor.chain().focus().clearNodes().run();
              editor.chain().focus().unsetAllMarks().run();
            }}
          />
          <EditorMenuBarSeparator />
          <EditorMenuBarButton
            icon={<RiArrowGoBackLine />}
            label={t("editor.button.undo", "Undo")}
            onClick={() => editor.chain().focus().undo().run()}
          />
          <EditorMenuBarButton
            icon={<RiArrowGoForwardLine />}
            label={t("editor.button.redo", "Redo")}
            onClick={() => editor.chain().focus().redo().run()}
          />
          <EditorMenuBarSeparator />

          <EditorMenuBarButton
            icon={<RiLink />}
            isDisabled={state.selectionEmpty && !state.isLink}
            label={t("editor.button.link", "Add link")}
            onClick={(/* event */) => {
              setLinkValue(editor.getAttributes("link")?.href ?? "");

              setNewTabActive(
                editor.getAttributes("link")?.target === "_blank"
              );

              setShowLinkEditScreen(true);
            }}
            isActive={state.isLink}
          />

          {state.isLink && (
            <EditorMenuBarButton
              icon={<RiLinkUnlink />}
              label={t("editor.button.unlink", "Remove link")}
              onClick={() => editor.chain().focus().unsetLink().run()}
            />
          )}
        </HStack>
      )}
    </>
  );
};

export const TextEditor = ({
  name,
  type,
  placeholder,
  onChange,
  content,
  contentType = "html",
  maxLength,
  isInvalid,
  size = "small",
  ariaLabel,
  ariaDescribedBy,
  inlineOnly = false,
}: {
  name: string;
  size?: string;
  type: TextEditorTypes;
  onChange: (content: string | Record<string, unknown>) => void;
  content: Content | undefined;
  contentType?: "html" | "json";
  placeholder?: string;
  maxLength?: number;
  isInvalid?: boolean;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  /**
   * Only paragraphs with bold, italic, line breaks and links: no headings and no lists, so they are
   * neither offered nor kept when text is pasted. The badge then counts the visible text, as the form's
   * and the API's limit do.
   */
  inlineOnly?: boolean;
}) => {
  const { t } = useTranslation();
  const [isFocussed, setIsFocussed] = useState(false);
  const extensions = [];
  extensions.push(Document, Text, Paragraph);
  extensions.push(Dropcursor, Gapcursor);
  extensions.push(Bold, Italic);
  if (!inlineOnly) {
    extensions.push(Heading);
    extensions.push(BulletList, OrderedList, ListItem);
  }
  extensions.push(UndoRedo);
  extensions.push(
    Link.configure({
      openOnClick: false,
      linkOnPaste: true,
      HTMLAttributes: {
        target: "",
        rel: "",
      },
    })
  );
  extensions.push(HardBreak);

  if (placeholder) extensions.push(Placeholder.configure({ placeholder }));

  const editor = useEditor({
    editable: true,
    // Create the editor during the first render, so the toolbar and the badge
    // never see a missing editor (the app renders only in the browser).
    immediatelyRender: true,
    extensions,
    content,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        ...(ariaLabel ? { "aria-label": ariaLabel } : {}),
        ...(ariaDescribedBy ? { "aria-describedby": ariaDescribedBy } : {}),
      },
    },
    // triggered on every change
    onUpdate({ editor }) {
      if (contentType === "html") onChange.call(null, editor.getHTML());

      if (contentType === "json") onChange.call(null, editor.getJSON());
    },
    onFocus() {
      setIsFocussed(true);
    },
    onBlur() {
      setIsFocussed(false);
    },
  });

  // The badge shows the document's content size less the open/close tokens of
  // the first paragraph, so an empty editor reads 0; the markup of further
  // blocks and of hard breaks counts too.
  const characterCount = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e) return 0;
      if (inlineOnly) return (htmlToString(e.getHTML()) ?? "").length;
      return e.state.doc.content.size - 2;
    },
  });

  if (!editor) return null;

  return (
    <Box
      className={`editor ${type} ${size} ${isFocussed ? "is-focussed" : ""} ${
        maxLength && maxLength > 0 ? "has-char-count" : ""
      } ${isInvalid ? "is-error" : ""}`}
    >
      {type !== "nomenu" && (
        <EditorMenuBar
          {...{ type, editor, name, editorIsFocussed: isFocussed }}
        />
      )}
      <Box className="wrapper">
        <EditorContent editor={editor} />
      </Box>
      {maxLength && maxLength > 0 && editor && (
        <Box className="char-count">
          <Badge
            variant="subtle"
            colorPalette={characterCount > maxLength ? "red" : "green"}
          >
            {t(
              "editor.count.characters",
              "{{count}}/{{maxLength}} characters",
              {
                count: characterCount,
                maxLength,
              }
            )}
          </Badge>
        </Box>
      )}

      <Portal>
        <form></form>
      </Portal>
    </Box>
  );
};
