// Spec 005 check 3: a test that reaches for the network fails here instead of calling out.
globalThis.fetch = () => Promise.reject(new Error('Tests never use the network'));
