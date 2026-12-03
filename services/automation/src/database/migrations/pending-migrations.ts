export interface MigrationFile {
  readonly name: string;
  readonly sql: string;
}

const migrationNamePattern = /^\d{4}-[a-z0-9-]+\.sql$/;

export function isMigrationFileName(fileName: string): boolean {
  return migrationNamePattern.test(fileName);
}

// Returns the migrations still to apply, in name order. A migration that was
// applied but is no longer on disk means history was rewritten, which is
// refused rather than guessed around.
export function pendingMigrations(
  available: readonly MigrationFile[],
  appliedNames: readonly string[],
): MigrationFile[] {
  const availableNames = new Set(available.map((migration) => migration.name));
  const missing = appliedNames.filter((name) => !availableNames.has(name));
  if (missing.length > 0) {
    throw new Error(`Applied migrations are missing from disk: ${missing.join(", ")}`);
  }

  const applied = new Set(appliedNames);
  return available
    .filter((migration) => !applied.has(migration.name))
    .sort((first, second) => first.name.localeCompare(second.name));
}
