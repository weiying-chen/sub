export type Reporter = (
  path: string,
  helpers: { clearScreen: () => void }
) => Promise<void>
