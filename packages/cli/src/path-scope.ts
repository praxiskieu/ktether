import { isAbsolute, parse, relative, resolve, sep } from "node:path";

export function isContained(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

export function scopedPath(parent: string, path: string): string | undefined {
  if (parse(path).root !== "") return;
  const absolute = resolve(parent, path);
  if (isContained(parent, absolute)) return absolute;
}
