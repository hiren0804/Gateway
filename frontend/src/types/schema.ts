export interface SchemaField {
  key: string;
  type: string;
}

export interface SourceExtended {
  dbQuery?: string;
  dbDriver?: string;
}

export interface SchemaDiff {
  missing: MissingField[];
  mismatched: MismatchedField[];
  extra: ExtraField[];
  matched: MatchedField[];
}

export interface MissingField {
  internalPath: string;
  internalType: string;
  suggestion?: string;
}

export interface MismatchedField {
  path: string;
  internalType: string;
  externalType: string;
}

export interface ExtraField {
  externalPath: string;
  type: string;
}

export interface MatchedField {
  path: string;
  type: string;
}

export interface MappingRow {
  internalPath: string;
  sourceField: string;
  transform: string;
  type: 'missing' | 'mismatched' | 'matched';
}

