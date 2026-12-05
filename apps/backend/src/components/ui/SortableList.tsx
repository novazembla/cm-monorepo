import { useState, useEffect } from "react";
import {
  DragDropContext,
  Droppable,
  Draggable,
  type DropResult,
} from "@hello-pangea/dnd";
import { Box } from "@chakra-ui/react";

/** A row of the list: what it shows, or a function that renders it from its position. */
export type SortableItem = {
  id: string;
  content?:
    | React.ReactNode
    | ((position: { index: number }) => React.ReactNode);
};

const reorder = <T,>(list: T[], startIndex: number, endIndex: number) => {
  const result = Array.from(list);
  const [removed] = result.splice(startIndex, 1);
  result.splice(endIndex, 0, removed);

  return result;
};

export const SortableList = <T extends SortableItem>({
  items,
  onSortUpdate,
}: {
  items: T[];
  onSortUpdate?: (items: T[]) => void | Promise<void>;
}) => {
  const [storedItems, setStoredItems] = useState({ items });
  const [isUpdating, setIsUpdating] = useState(false);
  const onDragEnd = async (result: DropResult) => {
    // dropped outside the list
    if (!result.destination) {
      return;
    }

    if (result.destination.index === result.source.index) {
      return;
    }

    const orderedItems = reorder(
      storedItems.items,
      result.source.index,
      result.destination.index
    );

    setStoredItems({ items: orderedItems });

    if (typeof onSortUpdate === "function") {
      try {
        setIsUpdating(true);
        await onSortUpdate.call(null, orderedItems);
      } catch {
        // do noting
      } finally {
        setIsUpdating(false);
      }
    }
  };

  useEffect(() => {
    setStoredItems({ items });
  }, [items]);

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <Droppable droppableId="droppable">
        {(provided, doppableSnapshot) => (
          <Box {...provided.droppableProps} ref={provided.innerRef}>
            {storedItems.items.map((item, index) => (
              <Draggable
                key={item.id}
                draggableId={item.id}
                index={index}
                isDragDisabled={isUpdating}
              >
                {(provided, snapshot) => (
                  <Box
                    key={item.id}
                    ref={provided.innerRef}
                    {...provided.draggableProps}
                    {...provided.dragHandleProps}
                    opacity={
                      !snapshot.isDragging && doppableSnapshot.isDraggingOver
                        ? 0.6
                        : 1
                    }
                    className={snapshot.isDragging ? "is-dragged" : ""}
                    borderBottom={
                      snapshot.isDragging ? "1px solid #888" : "1px solid white"
                    }
                  >
                    {typeof item.content === "function"
                      ? item.content.call(null, { index })
                      : item.content}
                  </Box>
                )}
              </Draggable>
            ))}
            {provided.placeholder}
          </Box>
        )}
      </Droppable>
    </DragDropContext>
  );
};
