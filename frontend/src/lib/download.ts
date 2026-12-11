export function download(blob: Blob, name: string, type: string) {
  const a = document.createElement("a"), url = URL.createObjectURL(blob);
  a.href = url;
  a.download = `${name.replace(/[^\p{L}\p{N}]+/gu, "-")}.${type}`;
  a.click();
  // Some browsers read the file only after the click.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
