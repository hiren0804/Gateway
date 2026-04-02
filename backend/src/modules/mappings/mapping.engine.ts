import * as _ from 'lodash';
import { MappingProfile, FieldMapping } from '@prisma/client';
import { TransformType } from '@prisma/client';

export type AnyRecord = Record<string, any>;
export type TransformConfig = AnyRecord;

export interface TransformDefinition {
    fn: string;
    config?: TransformConfig | null;
}

export interface SchemaProperty {
    source: string;
    transform?: TransformDefinition;
}

export interface SchemaDefinition {
    properties: Record<string, SchemaProperty>;
}

export interface EntityFieldMapping {
    sourceField?: string;
    myField: string;
    transform: TransformType;
    transformConfig?: string | null;
    required?: boolean;
    defaultValue?: string;
    order: number;
}

const safeClone = <T>(obj: T): T => {
    if (obj === undefined) return undefined as any;
    return JSON.parse(JSON.stringify(obj));
};

const isPresent = (val: unknown): boolean => val !== null && val !== undefined;

const validateMapping = (map: EntityFieldMapping): string | null => {
    const source_path = map.sourceField || '';
    const target_path = map.myField || '';
    if (!map || !source_path || !target_path) return "Missing source or target path";
    return null;
};

const resolveTransform = (
    value: unknown,
    transformFn: TransformType | string,
    configStr: string | null | TransformConfig,
    context: AnyRecord
): unknown => {
    let config: TransformConfig = {};
    if (typeof configStr === 'string') {
        try {
            config = JSON.parse(configStr);
        } catch { }
    } else if (configStr) {
        config = configStr;
    }

    // Handle TransformType enum values and string fallbacks
    const transformKey = typeof transformFn === 'string' ? transformFn : transformFn as string;

    switch (transformKey) {
        case TransformType.direct:
        case TransformType.rename:
            return value ?? null;

        case TransformType.static:
            return config.staticValue ?? null;

        case TransformType.template:
            if (!config.template || typeof value !== 'string') return value;
            return config.template.replace(/\\{([\\w.\\[\\]]+)\\}/g, (_, k: string) => {
                const replacement = _.get(context, k) ?? '';
                return String(replacement);
            });

        case TransformType.js_expression:
            if (!config.expression) return value;
            try {
                return new Function('value', 'row', `return (${config.expression})`)(value, context);
            } catch {
                return value;
            }

        case TransformType.date_format:
            if (!value) return value;
            try {
                const d = new Date(value as any);
                if (isNaN(d.getTime())) return value;
                switch (config.format) {
                    case 'iso': return d.toISOString();
                    case 'date': return d.toISOString().split('T')[0];
                    case 'timestamp': return d.getTime();
                    default: return d.toISOString();
                }
            } catch {
                return value;
            }

        case TransformType.number_format: {
            const num = Number(value);
            if (isNaN(num)) return value;
            if (config.precision != null) return Number(num.toFixed(config.precision));
            return num;
        }

        case 'TO_UPPER':
            return typeof value === 'string' ? value.toUpperCase() : value;
        case 'TO_LOWER':
            return typeof value === 'string' ? value.toLowerCase() : value;

        default:
            return value;
    }
};

export class MappingEngine {
    static transform(input: unknown, mappings: EntityFieldMapping[]): AnyRecord {
        if (!MappingEngine.isValidMappings(mappings)) {
            return safeClone(input as AnyRecord) ?? {};
        }

        const normalised = MappingEngine.normalizeInput(input);
        const output: AnyRecord = safeClone(normalised);
        const fullSource: AnyRecord = safeClone(normalised);

        for (const map of mappings) {
            if (MappingEngine.skipInvalidMapping(map)) continue;
            MappingEngine.applyMapping(output, normalised, fullSource, map);
        }

        return output;
    }

    static transformArray(items: unknown, mappings: EntityFieldMapping[]): AnyRecord[] {
        if (!Array.isArray(items)) {
            return [MappingEngine.transform(items, mappings)];
        }
        return items.map((item) => MappingEngine.transform(item, mappings));
    }
    static schemaTransform(input: unknown, schema: SchemaDefinition | null): AnyRecord {
        const base = MappingEngine.initializeFromInput(input);
        if (!MappingEngine.isValidSchema(schema)) return base;

        const unwrapped = MappingEngine.unwrapRowString(input, schema!);
        if (unwrapped) {
            console.log('[schemaTransform] Unwrapped row string:', unwrapped);
            return unwrapped;
        }

        const output: AnyRecord = {};
        const rawInput = MappingEngine.getRawInput(input, base);
        const keyAliasMap = MappingEngine.buildKeyAliasMap(rawInput, schema!);
        const properties = schema!.properties ?? {};

        const keysWithArrayChildren = new Set<string>();
        for (const targetPath of Object.keys(properties)) {
            if (targetPath.includes('[]')) {
                const parentKey = targetPath.split('[]')[0];
                keysWithArrayChildren.add(parentKey);
            }
        }

        for (const [targetPath, prop] of Object.entries(properties)) {
            if (MappingEngine.skipInvalidProperty(prop, targetPath)) continue;

            const isRedundantParent = keysWithArrayChildren.has(targetPath) && !targetPath.includes('[]');
            if (isRedundantParent) continue;

            const resolvedSource = MappingEngine.remapSourcePath(prop.source, keyAliasMap);
            const resolvedProp = resolvedSource !== prop.source ? { ...prop, source: resolvedSource } : prop;

            if (resolvedProp.source.includes('[]')) {
                const [arrayPath, field] = resolvedProp.source.split('[].');
                const targetArrayPath = targetPath.split('[]')[0];
                const targetField = targetPath.split('[].')[1];

                const arr = _.get(rawInput, arrayPath);
                if (!Array.isArray(arr)) continue;

                const existingArr: AnyRecord[] = _.get(output, targetArrayPath) || arr.map(() => ({}));
                arr.forEach((item: AnyRecord, index: number) => {
                    if (!existingArr[index]) existingArr[index] = {};
                    _.set(existingArr[index], targetField, _.get(item, field));
                });

                _.set(output, targetArrayPath, existingArr);
                continue;
            }

            const value = MappingEngine.resolvePropertyValue(resolvedProp, rawInput, base);
            if (!isPresent(value)) continue;
            _.set(output, targetPath, value);
        }

        return output;
    }

    private static unwrapRowString(input: unknown, schema: SchemaDefinition): AnyRecord | null {
        const obj = input as AnyRecord;

        if (
            !obj ||
            typeof obj !== 'object' ||
            Object.keys(obj).length !== 1 ||
            typeof obj['row'] !== 'string'
        ) return null;

        const rowStr = obj['row'] as string;
        if (!rowStr.startsWith('(') || !rowStr.endsWith(')')) return null;

        const inner = rowStr.slice(1, -1);
        const values = inner.split(',').map(v => v.trim());

        // Get only schema entries that match the number of returned values
        // Don't require exact count match — just map what we have
        const entries = Object.entries(schema.properties ?? {});

        // Only map first N entries where N = number of values returned
        const mappableEntries = entries.slice(0, values.length);

        if (mappableEntries.length === 0) return null;

        console.warn(
            `[schemaTransform] Partial row unwrap: ${values.length} values → mapping first ${mappableEntries.length} schema fields`
        );

        const result: AnyRecord = {};
        mappableEntries.forEach(([targetPath], index) => {
            const val = values[index];
            _.set(result, targetPath, val === '' ? null : val);
        });

        return result;
    }

    // Builds alias map without mutating rawInput
    private static buildKeyAliasMap(
        rawInput: AnyRecord,
        schema: SchemaDefinition
    ): Record<string, string> {
        const aliasMap: Record<string, string> = {};

        const expectedTopKeys = new Set<string>();
        for (const prop of Object.values(schema.properties ?? {})) {
            if (prop?.source) {
                const topKey = prop.source.split('.')[0].replace(/\[\]/g, '');
                if (topKey) expectedTopKeys.add(topKey);
            }
        }

        const actualKeys = Object.keys(rawInput);
        const alreadyMapped = new Set<string>();

        for (const expectedKey of expectedTopKeys) {
            if (expectedKey in rawInput) continue; // exists, no remap needed

            // Find first actual key that is an unmapped object and not a known schema key
            const match = actualKeys.find(actualKey =>
                !alreadyMapped.has(actualKey) &&
                !expectedTopKeys.has(actualKey) &&
                typeof rawInput[actualKey] === 'object' &&
                rawInput[actualKey] !== null &&
                !Array.isArray(rawInput[actualKey])
            );

            if (match) {
                aliasMap[expectedKey] = match;
                alreadyMapped.add(match);
                // console.log(`[MappingEngine] Alias: "${expectedKey}" → "${match}"`);
            }
        }

        return aliasMap;
    }

    //  Replaces top-level key segment using alias map
    private static remapSourcePath(
        sourcePath: string,
        aliasMap: Record<string, string>
    ): string {
        if (!sourcePath || Object.keys(aliasMap).length === 0) return sourcePath;
        const topKey = sourcePath.split('.')[0].replace(/\[\]/g, '');
        if (aliasMap[topKey]) {
            return sourcePath.replace(topKey, aliasMap[topKey]);
        }
        return sourcePath;
    }
    static schemaTransformArray(
        items: unknown[],
        schema: SchemaDefinition | null
    ): AnyRecord[] {
        if (!schema?.properties) {
            return Array.isArray(items) ? safeClone(items) as AnyRecord[] : [safeClone(items) as AnyRecord];
        }
        if (!Array.isArray(items)) {
            return [MappingEngine.schemaTransform(items, schema)];
        }
        return items.map((item) => MappingEngine.schemaTransform(item, schema));
    }

    static getNestedValue(obj: any, path: string): any {
        if (!path) return obj;
        return _.get(obj, path);
    }

    static setNestedValue(obj: any, path: string, value: any): void {
        if (!path) return;
        _.set(obj, path, value);
    }

    static applyReverseMappingProfile(data: any, profile: MappingProfile & { fieldMappings?: FieldMapping[] }): any {
        if (!profile?.fieldMappings?.length) {
            return data;
        }

        const reverseMappings: FieldMapping[] = profile.fieldMappings!.map(fm => ({
            sourceField: fm.myField,
            myField: fm.sourceField || fm.myField,
            transform: fm.transform,
            transformConfig: fm.transformConfig,
            required: fm.required,
            defaultValue: fm.defaultValue,
            order: fm.order,
        })).filter(fm => fm.sourceField && fm.myField) as FieldMapping[];

        return MappingEngine.applyProfileTransform(data, reverseMappings, {
            strictMode: profile.strictMode ?? true,
        });
    }
    static applyProfileTransform(
        externalData: any,
        fieldMappings: FieldMapping[],
        profileConfig: {
            strictMode?: boolean;
            responseRootPath?: string;
            myResponseRootPath?: string;
        } = {}
    ): any {
        const {
            strictMode = false,
            responseRootPath,
            myResponseRootPath = undefined
        } = profileConfig;

        // ─── STRIP ARRAY PREFIX ───────────────────────────────────────────────
        const stripArrayPrefix = (path: string): string => {
            if (!path) return '';
            const match = path.match(/^[^[]+\[\]\.(.+)$/);
            if (match) return match[1];
            if (/^[^[]+\[\]$/.test(path)) return '';
            return path;
        };

        // ─── RESOLVE ROOT ─────────────────────────────────────────────────────
        let root: any = externalData;

        if (responseRootPath) {
            root = MappingEngine.getNestedValue(externalData, responseRootPath);
        } else if (!Array.isArray(externalData) && externalData && typeof externalData === 'object') {
            const firstArrayKey = Object.keys(externalData).find(k => Array.isArray(externalData[k]));
            if (firstArrayKey) root = externalData[firstArrayKey];
        }

        if (root == null) {
            console.warn('[MappingEngine] Root is null. Check responseRootPath:', responseRootPath);
            return null;
        }

        if (!fieldMappings?.length) return root;

        const sortedMappings = [...fieldMappings].sort((a, b) => a.order - b.order);

        // ─── CLASSIFY MAPPINGS ────────────────────────────────────────────────
        // arrayParentKeys: keys that have child [] mappings
        // e.g. "users[].id" exists → "users" is an array parent key
        const arrayParentKeys = new Map<string, string>(); // sourceParent → targetParent
        for (const fm of sortedMappings) {
            if (fm.sourceField?.includes('[]')) {
                const sourceParent = fm.sourceField.split('[]')[0];  // "users[].id" → "users"
                const targetParent = fm.myField?.split('[]')[0] ?? sourceParent; // "data[].id" → "data"
                arrayParentKeys.set(sourceParent, targetParent);
            }
        }

        // Split into:
        // - parentMappings: plain "users → users" where "users[].*" children exist
        // - rowMappings: everything else (including "users[].id" etc.)
        const parentMappings: FieldMapping[] = [];
        const rowMappings: FieldMapping[] = [];

        for (const fm of sortedMappings) {
            const isArrayParent =
                !fm.sourceField?.includes('[]') &&
                arrayParentKeys.has(fm.sourceField ?? '');

            if (isArrayParent) {
                parentMappings.push(fm);
            } else {
                rowMappings.push(fm);
            }
        }

        // ─── NORMALIZE ROW MAPPINGS ───────────────────────────────────────────
        const normalizedMappings = rowMappings.map(fm => ({
            ...fm,
            strippedSource: stripArrayPrefix(fm.sourceField ?? ''),
            strippedTarget: stripArrayPrefix(fm.myField ?? ''),
        }));

        const allowedFullPaths = new Set(
            normalizedMappings.map(m => m.strippedTarget).filter(Boolean)
        );

        // ─── MAP SINGLE ROW ───────────────────────────────────────────────────
        const mapRow = (row: any): any => {
            const result: any = {};

            for (const fm of normalizedMappings) {
                const { strippedSource, strippedTarget } = fm;
                if (!strippedTarget) continue;

                const rawValue = strippedSource
                    ? MappingEngine.getNestedValue(row, strippedSource)
                    : undefined;

                let transformed: any;
                if (
                    fm.transform &&
                    fm.transform !== TransformType.direct &&
                    fm.transform !== TransformType.rename
                ) {
                    transformed = resolveTransform(rawValue, fm.transform, fm.transformConfig, row);
                } else {
                    transformed = rawValue ?? fm.defaultValue ?? null;
                }

                if (fm.required && (transformed == null || transformed === '')) {
                    throw new Error(`Required field "${fm.myField}" is missing or empty`);
                }

                MappingEngine.setNestedValue(result, strippedTarget, transformed);
            }

            return strictMode
                ? MappingEngine.applyStrictFilter(result, allowedFullPaths)
                : result;
        };

        // ─── MAP ALL ROWS ─────────────────────────────────────────────────────
        const mappedRows = Array.isArray(root) ? root.map(mapRow) : mapRow(root);

        // ─── WRAP WITH PARENT MAPPINGS ────────────────────────────────────────
        // If parent mappings exist e.g. "users → users", wrap mapped rows inside
        // { users: [...mappedRows] } using the target key from the parent mapping
        if (parentMappings.length > 0) {
            const finalResult: any = {};

            for (const pm of parentMappings) {
                const targetKey = pm.myField ?? pm.sourceField!;
                console.log(`[MappingEngine] Wrapping mapped array into "${targetKey}"`);
                MappingEngine.setNestedValue(finalResult, targetKey, mappedRows);
            }

            // Also apply myResponseRootPath on top if set
            if (myResponseRootPath) {
                const wrapped: any = {};
                MappingEngine.setNestedValue(wrapped, myResponseRootPath, finalResult);
                return wrapped;
            }

            return finalResult;
        }

        // ─── WRAP IN myResponseRootPath IF SET ───────────────────────────────
        if (myResponseRootPath) {
            const finalResult: any = {};
            MappingEngine.setNestedValue(finalResult, myResponseRootPath, mappedRows);
            return finalResult;
        }

        return mappedRows;
    }

    private static applyStrictFilter(data: any, allowedPaths: Set<string>): any {
        if (Array.isArray(data)) {
            return data.map(item => MappingEngine.applyStrictFilter(item, allowedPaths));
        }
        if (data == null || typeof data !== 'object') {
            return data;
        }

        const result: any = {};

        for (const path of allowedPaths) {
            if (!path) continue;
            const value = _.get(data, path);
            if (value !== undefined) {
                _.set(result, path, value);
            }
        }

        return result;
    }

    private static isValidMappings(mappings: EntityFieldMapping[]): boolean {
        return Array.isArray(mappings) && mappings.length > 0;
    }

    private static normalizeInput(input: unknown): AnyRecord {
        if (input === null || input === undefined) return {};
        if (typeof input !== "object") return { value: input };
        return input as AnyRecord;
    }

    private static skipInvalidMapping(map: EntityFieldMapping): boolean {
        const invalid = validateMapping(map);
        if (invalid) {
            console.warn(`[MappingEngine] Skipping invalid mapping (${invalid}):`, map);
            return true;
        }
        return false;
    }

    private static applyMapping(
        output: AnyRecord,
        source: AnyRecord,
        fullSource: AnyRecord,
        map: EntityFieldMapping
    ): void {
        const source_path = map.sourceField || '';
        const target_path = map.myField || '';
        let value: unknown = _.get(source, source_path);

        if (map.transform) {
            const config = map.transformConfig ?? null;
            value = resolveTransform(value, map.transform, config, fullSource);
        }

        if (!isPresent(value)) return;

        _.set(output, target_path, value);

        if (source_path !== target_path) {
            _.unset(output, source_path);
        }
    }

    private static initializeFromInput(input: unknown): AnyRecord {
        if (input === null || input === undefined) return {};
        if (typeof input !== "object") return { value: input };
        return safeClone(input as AnyRecord);
    }

    private static isValidSchema(schema: SchemaDefinition | null): boolean {
        return !!(schema?.properties && typeof schema.properties === "object");
    }

    private static getRawInput(input: unknown, fallback: AnyRecord): AnyRecord {
        return (input !== null && input !== undefined && typeof input === "object")
            ? (input as AnyRecord)
            : fallback;
    }

    private static skipInvalidProperty(
        prop: SchemaProperty | undefined,
        targetPath: string
    ): boolean {
        if (!prop || typeof prop.source !== "string" || !prop.source) {
            console.warn(`[MappingEngine] schemaTransform: skipping entry "${targetPath}" — missing valid source`);
            return true;
        }
        return false;
    }

    private static resolvePropertyValue(
        prop: SchemaProperty,
        rawInput: AnyRecord,
        base: AnyRecord
    ): unknown {
        let value: unknown = _.get(rawInput, prop.source) ?? _.get(base, prop.source);

        if (prop.transform?.fn) {
            const normalisedFn = prop.transform.fn.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase();
            const config = prop.transform.config ?? null;
            value = resolveTransform(value, normalisedFn, config, rawInput);
        }

        return value;
    }

    private static writeProperty(
        output: AnyRecord,
        targetPath: string,
        value: unknown,
        sourcePath: string,
        sourcesToRemove: Set<string>
    ): void {
        if (sourcePath.includes("[]")) {
            const [arrayPath] = sourcePath.split("[].");
            console.log(`[MappingEngine] Found array path: ${arrayPath}`);
            sourcesToRemove.add(arrayPath);
        }
        console.log(`[MappingEngine] Setting value for "${targetPath}":`, value, targetPath, output);
        _.set(output, targetPath, value);

        if (sourcePath !== targetPath) {
            console.log(`[MappingEngine] Moving value from "${sourcePath}" to "${targetPath}"`);
            sourcesToRemove.add(sourcePath);
        }
    }

    private static removeSourceKeys(output: AnyRecord, sourcesToRemove: Set<string>): void {
        for (const sourcePath of sourcesToRemove) {
            _.unset(output, sourcePath);
        }
    }
}

