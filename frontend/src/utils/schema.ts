import type { SchemaDiff, MissingField, MismatchedField, ExtraField, MatchedField } from '../types/schema';

export function extractFields(schema: any, prefix?: string): Record<string, any> {
  const out: Record<string, any> = {};
  if (!schema || typeof schema !== 'object') return out;
  
  const props = schema.properties && typeof schema.properties === 'object'
    ? schema.properties
    : schema;
    
  for (const key of Object.keys(props)) {
    const val = props[key];
    const path = prefix ? `${prefix}.${key}` : key;
    
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      if (val.properties && typeof val.properties === 'object') {
        Object.assign(out, extractFields(val, path));
      } else {
        out[path] = val;
      }
    } else {
      out[path] = { type: typeof val };
    }
  }
  return out;
}

export function inferSchemaFromResponse(data: any): any {
  if (Array.isArray(data)) {
    if (!data.length) return { properties: {} };
    data = data[0];
  }
  
  if (!data || typeof data !== 'object') {
    return { properties: { value: { type: typeof data } } };
  }

  // Unwrap common envelopes
  const envelopeKeys = ['data', 'result', 'response', 'body', 'payload', 'items'];
  for (const k of envelopeKeys) {
    if (data[k] && typeof data[k] === 'object') {
      const inner = Array.isArray(data[k]) ? data[k][0] : data[k];
      if (inner && typeof inner === 'object') {
        data = inner;
        break;
      }
    }
  }

  // Single top-level object unwrap
  const topKeys = Object.keys(data);
  if (topKeys.length === 1 && typeof data[topKeys[0]] === 'object' && data[topKeys[0]] !== null) {
    const inner = Array.isArray(data[topKeys[0]]) ? data[topKeys[0]][0] : data[topKeys[0]];
    if (inner && typeof inner === 'object') data = inner;
  }

  const props: Record<string, any> = {};
  
  function walk(obj: any, pfx?: string) {
    if (!obj || typeof obj !== 'object') return;
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      const path = pfx ? `${pfx}.${k}` : k;
      
      if (v === null) {
        props[path] = { type: 'null' };
      } else if (typeof v === 'boolean') {
        props[path] = { type: 'boolean' };
      } else if (typeof v === 'number') {
        props[path] = { type: Number.isInteger(v) ? 'integer' : 'number' };
      } else if (typeof v === 'string') {
        props[path] = { type: 'string' };
      } else if (Array.isArray(v)) {
        props[path] = { type: 'array' };
      } else if (typeof v === 'object') {
        props[path] = { type: 'object' };
        walk(v, path);
      }
    }
  }
  
  walk(data, '');
  return { properties: props };
}

export function diffSchemas(internalSchema: any, externalSchema: any): SchemaDiff {
  const iFields = extractFields(internalSchema);
  const eFields = extractFields(externalSchema);
  const iKeys = new Set(Object.keys(iFields));
  const eKeys = new Set(Object.keys(eFields));
  
  const missing: MissingField[] = [];
  const extra: ExtraField[] = [];
  const mismatched: MismatchedField[] = [];
  const matched: MatchedField[] = [];
  
  for (const key of iKeys) {
    if (!eKeys.has(key)) {
      missing.push({
        internalPath: key,
        internalType: iFields[key].type || 'any',
suggestion: findClosest(key, Array.from(eKeys)) as string,
      });
    } else {
      const it = iFields[key].type || '';
      const et = eFields[key].type || '';
      if (it && et && it !== et) {
        mismatched.push({ path: key, internalType: it, externalType: et });
      } else {
        matched.push({ path: key, type: it || et || 'any' });
      }
    }
  }
  
  for (const key of eKeys) {
    if (!iKeys.has(key)) {
      extra.push({ externalPath: key, type: eFields[key].type || 'any' });
    }
  }
  
  return { missing, extra, mismatched, matched };
}

export function findClosest(target: string, candidates: string[]): string | null {
  if (!candidates.length) return null;
  
  const norm = (s: string) => s.toLowerCase().replace(/[_\-.]/g, '');
  const nt = norm(target);
  const exact = candidates.find(c => norm(c) === nt);
  if (exact) return exact;
  
  let best: string | null = null;
  let bestD = Infinity;
  
  for (const c of candidates) {
    const d = levenshtein(nt, norm(c));
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  
  return bestD <= Math.max(3, Math.floor(target.length * 0.4)) ? best : null;
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (__, j) => 
      i === 0 ? j : j === 0 ? i : 0
    )
  );
  
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

