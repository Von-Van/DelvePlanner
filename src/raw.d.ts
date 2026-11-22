/** Vite's `?raw` imports: a file's text, used by tests that check the app against repository files. */
declare module "*?raw" {
  const text: string;
  export default text;
}
