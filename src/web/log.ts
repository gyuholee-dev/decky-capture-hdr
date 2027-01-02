// What opening a picture takes, step by step, in the browser's console, while the server is started for developing.
// Times count from the moment the picture, or another view of it, was asked for.
let on = false;
let from = 0;

export const setLogging = (value: boolean) => (on = value);
export const since = (start: number) => Math.round(performance.now() - start);

export function begin(what: string) {
  from = performance.now();
  log(what);
}

export function log(text: string) {
  if (on) console.log(`[CaptureHDR] +${since(from)} ms  ${text}`);
}
