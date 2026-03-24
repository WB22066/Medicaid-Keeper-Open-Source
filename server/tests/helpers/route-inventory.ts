import type { Express } from "express";

interface Layer {
  route?: {
    path: string;
    methods: Record<string, boolean>;
  };
  name?: string;
  handle?: {
    stack?: Layer[];
  };
  regexp?: RegExp;
  keys?: Array<{ name: string }>;
  path?: string;
}

function extractPrefix(layer: Layer): string {
  if (layer.path) return layer.path;

  if (layer.regexp && layer.keys) {
    if (layer.keys.length === 0) {
      const src = layer.regexp.source;
      if (src === "^\\/?$" || src === "^\\/?" || src === "^\\/?(?=\\/|$)") return "/";
      const match = src.match(/^\^\\\/([a-zA-Z0-9_\\/-]+)/);
      if (match) return "/" + match[1].replace(/\\\//g, "/");
    } else {
      let src = layer.regexp.source;
      for (const key of layer.keys) {
        src = src.replace(/\(\?:\(\[\\\/\]\+\?\)\)|\(\?:\(\[\^\\\/\]\+\?\)\)/, `:${key.name}`);
      }
      const cleaned = src
        .replace(/^\^/, "")
        .replace(/\\\/\?\(\?=\\\/\|\$\)$/, "")
        .replace(/\\\//g, "/");
      if (cleaned && !cleaned.includes("(")) return cleaned;
    }
  }
  return "";
}

function walkStack(stack: Layer[], prefix: string, results: string[]): void {
  for (const layer of stack) {
    if (layer.route) {
      const fullPath = normalizePath(prefix + layer.route.path);
      for (const method of Object.keys(layer.route.methods)) {
        if (layer.route.methods[method]) {
          results.push(`${method.toUpperCase()} ${fullPath}`);
        }
      }
    } else if (layer.name === "router" && layer.handle?.stack) {
      const layerPrefix = extractPrefix(layer);
      walkStack(layer.handle.stack, prefix + layerPrefix, results);
    }
  }
}

function normalizePath(p: string): string {
  return p.replace(/\/+/g, "/").replace(/\/$/, "") || "/";
}

export function extractRouteInventory(app: Express): string[] {
  const router = (app as any)._router;
  if (!router || !router.stack) {
    throw new Error("Express app has no router stack. Was the app initialized?");
  }

  const results: string[] = [];
  walkStack(router.stack, "", results);
  results.sort();
  return results;
}
