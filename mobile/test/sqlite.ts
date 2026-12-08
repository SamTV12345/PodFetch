/**
 * expo-sqlite on top of Node's built-in SQLite: the app's SQL really runs
 * (ON CONFLICT, COALESCE, ...), only in memory. One database per name, so
 * modules that open the same file share it like on a device.
 */
type Param = string | number | null
type Statement = { run: (...p: Param[]) => unknown; get: (...p: Param[]) => unknown; all: (...p: Param[]) => unknown[] }
type Database = { exec: (sql: string) => void; prepare: (sql: string) => Statement; close: () => void }
type SqliteModule = { DatabaseSync: new (path: string) => Database }

// A Node built-in; getBuiltinModule bypasses Jest's module registry.
const { DatabaseSync } = (process as unknown as { getBuiltinModule: (id: string) => SqliteModule }).getBuiltinModule(
    'node:sqlite',
)

const databases = new Map<string, Database>()

const params = (values: unknown[] = []) => values.map((value) => (value === undefined ? null : (value as Param)))

export const openDatabaseSync = (name: string) => {
    let db = databases.get(name)
    if (!db) {
        db = new DatabaseSync(':memory:')
        databases.set(name, db)
    }
    const database = db
    return {
        execSync: (sql: string) => database.exec(sql),
        runSync: (sql: string, values?: unknown[]) => database.prepare(sql).run(...params(values)),
        getFirstSync: <T>(sql: string, values?: unknown[]) =>
            (database.prepare(sql).get(...params(values)) as T | undefined) ?? null,
        getAllSync: <T>(sql: string, values?: unknown[]) => database.prepare(sql).all(...params(values)) as T[],
    }
}

/** Empties every table of a database, e.g. between tests. */
export const clearDatabase = (name: string) => {
    const db = databases.get(name)
    if (!db) return
    const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .all() as {
        name: string
    }[]
    for (const { name: table } of tables) db.exec(`DELETE FROM ${table}`)
}
