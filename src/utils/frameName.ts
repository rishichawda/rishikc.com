// A built image keeps its original file name as the start of its name (purple_sunbird.<hash>.jpg); in dev it is the whole name.
export function frameName(src: string): string | undefined {
  const file = src.split("/").at(-1)?.split("?")[0];
  if (!file) return undefined;
  const built = file.match(/^(.+)\.[A-Za-z0-9_-]{6,}\.([a-z0-9]+)$/);
  return built ? `${built[1]}.${built[2]}` : file;
}
