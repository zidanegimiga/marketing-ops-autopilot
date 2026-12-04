const key = "console-token";

// Where the console token is kept between page loads. sessionStorage in the
// browser, so closing the tab forgets it.
export interface TokenStorage {
  read(): string | null;
  write(token: string): void;
  clear(): void;
}

export function createSessionTokenStorage(storage: Storage = sessionStorage): TokenStorage {
  return {
    read: () => storage.getItem(key),
    write: (token) => storage.setItem(key, token),
    clear: () => storage.removeItem(key),
  };
}

export function createMemoryTokenStorage(initial: string | null = null): TokenStorage {
  let token = initial;
  return {
    read: () => token,
    write: (value) => {
      token = value;
    },
    clear: () => {
      token = null;
    },
  };
}
