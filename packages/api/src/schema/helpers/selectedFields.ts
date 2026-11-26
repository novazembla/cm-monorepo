import { Kind } from "graphql";
import type {
  DirectiveNode,
  FieldNode,
  GraphQLResolveInfo,
  SelectionSetNode,
} from "graphql";
import { variableValue } from "./variableValue.js";

// the value of the `if` argument of @skip or @include
const directiveCondition = (
  info: GraphQLResolveInfo,
  directive: DirectiveNode
): boolean => {
  const value = directive.arguments?.find((a) => a.name.value === "if")?.value;
  if (!value) return false;
  if (value.kind === Kind.BOOLEAN) return value.value;
  if (value.kind === Kind.VARIABLE)
    return variableValue(info, value.name.value).value === true;
  return false;
};

const isExcluded = (
  info: GraphQLResolveInfo,
  directives: readonly DirectiveNode[] | undefined
): boolean => {
  for (const directive of directives ?? []) {
    if (directive.name.value === "skip" && directiveCondition(info, directive))
      return true;
    if (
      directive.name.value === "include" &&
      !directiveCondition(info, directive)
    )
      return true;
  }
  return false;
};

// every field node selected directly in the given selection sets, through
// inline fragments and named fragments; every type here is a concrete object
// type, so a type condition never filters anything out
const collectFields = (
  info: GraphQLResolveInfo,
  selectionSets: readonly (SelectionSetNode | undefined)[],
  visitedFragments: Set<string> = new Set()
): FieldNode[] => {
  const fields: FieldNode[] = [];

  for (const selectionSet of selectionSets) {
    for (const selection of selectionSet?.selections ?? []) {
      if (isExcluded(info, selection.directives)) continue;

      if (selection.kind === Kind.FIELD) {
        if (!selection.name.value.startsWith("__")) fields.push(selection);
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        fields.push(
          ...collectFields(info, [selection.selectionSet], visitedFragments)
        );
      } else {
        const name = selection.name.value;
        const fragment = info.fragments[name];
        if (!fragment || visitedFragments.has(name)) continue;
        // a fragment selected twice at one level adds nothing new
        visitedFragments.add(name);
        fields.push(
          ...collectFields(info, [fragment.selectionSet], visitedFragments)
        );
      }
    }
  }

  return fields;
};

/** The field names selected directly under the field being resolved. */
export const selectedFields = (info: GraphQLResolveInfo): Set<string> =>
  new Set(
    collectFields(
      info,
      info.fieldNodes.map((node) => node.selectionSet)
    ).map((node) => node.name.value)
  );

/**
 * The field names selected under the child field `fieldName` (every alias of
 * it merged); undefined when the query does not select that field.
 */
export const selectedSubFields = (
  info: GraphQLResolveInfo,
  fieldName: string
): Set<string> | undefined => {
  const children = collectFields(
    info,
    info.fieldNodes.map((node) => node.selectionSet)
  ).filter((node) => node.name.value === fieldName);
  if (children.length === 0) return undefined;

  return new Set(
    collectFields(
      info,
      children.map((node) => node.selectionSet)
    ).map((node) => node.name.value)
  );
};
