/** Loads the API client with the first request, so that pages open faster (NFR-09). */
export const connect = async () => (await import('./client')).api;
