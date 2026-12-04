export function download(name, type, body) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
