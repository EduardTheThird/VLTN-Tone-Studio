export function downloadText(name: string, extension: string, text: string, type = "text/plain"): void {
  const basename = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim().slice(0, 100) || "vltn-tone-studio";
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  Object.assign(document.createElement("a"), { href: url, download: `${basename}.${extension}` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function csv(rows: readonly (readonly (string | number)[])[]): string {
  return rows.map((row) => row.map((cell) => {
    const text = String(cell);
    const value = typeof cell === "string" && /^\s*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + value.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n") + "\r\n";
}
