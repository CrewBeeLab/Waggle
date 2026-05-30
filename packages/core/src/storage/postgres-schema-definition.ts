export type PostgresColumnType = "text" | "integer" | "boolean" | "jsonb" | "timestamptz";

export interface PostgresColumnDefinition {
  readonly name: string;
  readonly type: PostgresColumnType;
  readonly nullable: boolean;
  readonly defaultSql?: string;
}

export interface PostgresIndexDefinition {
  readonly name: string;
  readonly table: string;
  readonly columns: readonly string[];
  readonly unique?: boolean;
}

export interface PostgresTableDefinition {
  readonly name: string;
  readonly primaryKey: readonly string[];
  readonly columns: readonly PostgresColumnDefinition[];
  readonly jsonColumns: readonly string[];
  readonly ownsBusinessData: false;
}

export function defineTextColumn(name: string, nullable = false, defaultSql?: string): PostgresColumnDefinition {
  return definePostgresColumn(name, "text", nullable, defaultSql);
}

export function defineJsonbColumn(name: string, nullable = false, defaultSql?: string): PostgresColumnDefinition {
  return definePostgresColumn(name, "jsonb", nullable, defaultSql ?? (nullable ? undefined : "'{}'::jsonb"));
}

export function defineTimestampColumn(name: string, nullable = false, defaultSql?: string): PostgresColumnDefinition {
  return definePostgresColumn(name, "timestamptz", nullable, defaultSql ?? (nullable ? undefined : "now()"));
}

export function definePostgresColumn(name: string, type: PostgresColumnType, nullable = false, defaultSql?: string): PostgresColumnDefinition {
  return { name, type, nullable, ...(defaultSql === undefined ? {} : { defaultSql }) };
}

export function renderPostgresColumnSql(columnDefinition: PostgresColumnDefinition): string {
  const nullableSql = columnDefinition.nullable ? "" : " NOT NULL";
  const defaultSql = columnDefinition.defaultSql === undefined ? "" : ` DEFAULT ${columnDefinition.defaultSql}`;
  return `  ${columnDefinition.name} ${columnDefinition.type}${nullableSql}${defaultSql}`;
}

export function renderPostgresTableSql(tableDefinition: PostgresTableDefinition): string {
  const columnSql = tableDefinition.columns.map(renderPostgresColumnSql);
  const primaryKeySql = `  PRIMARY KEY (${tableDefinition.primaryKey.join(", ")})`;
  return `CREATE TABLE IF NOT EXISTS ${tableDefinition.name} (\n${[...columnSql, primaryKeySql].join(",\n")}\n);`;
}

export function renderPostgresIndexSql(indexDefinition: PostgresIndexDefinition): string {
  const uniqueSql = indexDefinition.unique === true ? "UNIQUE " : "";
  return `CREATE ${uniqueSql}INDEX IF NOT EXISTS ${indexDefinition.name} ON ${indexDefinition.table} (${indexDefinition.columns.join(", ")});`;
}

export function renderPostgresMigrationSql(
  tableDefinitions: readonly PostgresTableDefinition[],
  indexDefinitions: readonly PostgresIndexDefinition[]
): string {
  return [
    ...tableDefinitions.map(renderPostgresTableSql),
    ...indexDefinitions.map(renderPostgresIndexSql)
  ].join("\n\n");
}
