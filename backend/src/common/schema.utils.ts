import { HttpMethod } from '@prisma/client';

/**
 * Shared schema inference and template generation utilities
 * Used by SourcesService, GatewayService, and future frontend utils
 */

export interface SchemaField {
  key: string;
  type: string;
}

export function flattenKeys(obj: any, prefix = ''): SchemaField[] {
  if (!obj || typeof obj !== 'object') return [];
  return Object.entries(obj).flatMap(([k, v]) => {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      return [{ key: fullKey, type: 'object' }, ...flattenKeys(v, fullKey)];
    }
    if (Array.isArray(v)) {
      const sample = v[0];
      const fields: SchemaField[] = [{ key: fullKey, type: 'array' }];
      if (sample && typeof sample === 'object') {
        fields.push(...flattenKeys(sample, `${fullKey}[]`));
      }
      return fields;
    }
    return [{ key: fullKey, type: typeof v }];
  });
}

export function inferRequestSchema(sampleBody: any): SchemaField[] {
  return flattenKeys(sampleBody);
}

/**
 * Generate default request body template from schema
 * e.g. POST: { "user": { "name": "", "age": 0 }, "tags": [] }
 * Supports nested objects/arrays
 */
export function generateBodyTemplate(schema: SchemaField[], method?: HttpMethod): string {
  const template: Record<string, any> = {};
  
  for (const field of schema) {
    const parts = field.key.split('.');
    let current = template;
    
    // Navigate/build nested structure
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!current[part]) {
        current[part] = {};
      }
      current = current[part];
    }
    
    const leaf = parts[parts.length - 1];
    let defaultValue: any;
    
    switch (field.type) {
      case 'string':
      case 'email':
        defaultValue = method === 'PUT' || method === 'PATCH' ? '' : '';
        break;
      case 'number':
        defaultValue = 0;
        break;
      case 'integer':
        defaultValue = 1;
        break;
      case 'boolean':
        defaultValue = false;
        break;
      case 'array':
        defaultValue = [];
        break;
      case 'object':
        defaultValue = {};
        break;
      case 'null':
        defaultValue = null;
        break;
      default:
        defaultValue = '';
    }
    
    current[leaf] = defaultValue;
  }
  
  return JSON.stringify(template, null, 2);
}

/**
 * Convert flat SchemaField[] → JSON Schema / MappingEngine format
 */
export function buildSchemaDefinition(schema: SchemaField[]): Record<string, any> {
  const properties: Record<string, any> = {};
  for (const f of schema) {
    properties[f.key] = { source: f.key, type: f.type };
  }
  return { properties, type: 'object' };
}

export function parseSchema(schema: string | any): any {
  if (!schema) return null;
  let parsed: any;
  if (typeof schema === 'string') {
    try {
      parsed = JSON.parse(schema);
    } catch {
      return null;
    }
  } else {
    parsed = schema;
  }
  return parsed && typeof parsed === 'object' && parsed.properties ? parsed : null;
}

