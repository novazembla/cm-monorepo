type IdOption = { id: number };

export const mapGroupOptionsToData = (
  newData: Record<string, unknown> | null | undefined,
  options: readonly IdOption[] | null | undefined,
  key: string
): IdOption[] => {
  if (!newData || !options) return [];

  return options.reduce<IdOption[]>((acc, option) => {
    if (newData[`${key}_${option.id}`])
      acc.push({
        id: option.id,
      });
    return acc;
  }, []);
};

export const mapDataToGroupOptions = <D extends IdOption>(
  data: readonly D[] | null | undefined,
  options: readonly IdOption[] | null | undefined,
  key: string
): Record<string, boolean> => {
  if (!Array.isArray(data) || data.length === 0 || !Array.isArray(options))
    return {};

  return Object.fromEntries(
    options.map((option) => [
      `${key}_${option.id}`,
      data.findIndex((t) => t.id === option.id) > -1,
    ])
  );
};
