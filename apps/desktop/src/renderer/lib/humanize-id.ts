export function traitsSuffix(traits: readonly string[] | undefined): string {
  if (traits === undefined || traits.length === 0) return "";
  return ` · ${traits.map((trait) => humanizeId(trait).toLowerCase()).join(", ")}`;
}

export function humanizeId(id: string): string {
  const words = id
    .split(/[_\s]+/)
    .filter((word) => word.length > 0)
    .join(" ")
    .toLowerCase();
  return words.length === 0 ? id : words.charAt(0).toUpperCase() + words.slice(1);
}
