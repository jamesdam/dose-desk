// Spec 005 check 3: a test that reaches for the network fails here instead of calling out. Spec 006 lets a test reach
// a server it started itself on the loopback address, and nothing else.
const loopback = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  return url.hostname === '127.0.0.1' ? loopback(input, init) : Promise.reject(new Error('Tests never use the network'));
};
