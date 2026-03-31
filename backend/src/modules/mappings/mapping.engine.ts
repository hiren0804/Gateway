import * as _ from 'lodash';
import { MappingProfile } from './mapping-profile.entity';
import { FieldMapping, TransformType } from './field-mapping.entity';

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
        case TransformType.DIRECT:
        case TransformType.RENAME:
            return value ?? null;

        case TransformType.STATIC:
            return config.staticValue ?? null;

        case TransformType.TEMPLATE:
            if (!config.template || typeof value !== 'string') return value;
            return config.template.replace(/\\{([\\w.\\[\\]]+)\\}/g, (_, k: string) => {
                const replacement = _.get(context, k) ?? '';
                return String(replacement);
            });

        case TransformType.JS_EXPRESSION:
            if (!config.expression) return value;
            try {
                return new Function('value', 'row', `return (${config.expression})`)(value, context);
            } catch {
                return value;
            }

        case TransformType.DATE_FORMAT:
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

        case TransformType.NUMBER_FORMAT: {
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

        const output: AnyRecord = {};
        const sourcesToRemove = new Set<string>();
        let rawInput = MappingEngine.getRawInput(input, base);

        // ✅ Fix: remap source paths to match actual data structure
        // Find what top-level keys the schema sources expect vs what rawInput actually has
        rawInput = MappingEngine.remapInputKeys(rawInput, schema!);

        console.log('[schemaTransform] remapped rawInput:', JSON.stringify(rawInput)?.slice(0, 500));

        for (const [targetPath, prop] of Object.entries(schema!.properties ?? {})) {
            if (MappingEngine.skipInvalidProperty(prop, targetPath)) continue;

            if (prop.source.includes("[]")) {
                const [arrayPath, field] = prop.source.split("[].");
                const arr = _.get(rawInput, arrayPath);
                if (!Array.isArray(arr)) continue;
                const values = arr.map((item: AnyRecord) => _.get(item, field));
                _.set(output, targetPath, values);
                sourcesToRemove.add(arrayPath);
                continue;
            }

            const value = MappingEngine.resolvePropertyValue(prop, rawInput, base);
            if (!isPresent(value)) continue;
            MappingEngine.writeProperty(output, targetPath, value, prop.source, sourcesToRemove);
        }

        MappingEngine.removeSourceKeys(output, sourcesToRemove);
        return output;
    }

    // ✅ Detects key mismatches and remaps them
    // e.g. schema expects "user.id" but rawInput has "data.id" → remap data→user
    private static remapInputKeys(rawInput: AnyRecord, schema: SchemaDefinition): AnyRecord {
        // Collect all top-level source keys the schema expects
        const expectedTopKeys = new Set<string>();
        for (const prop of Object.values(schema.properties ?? {})) {
            if (prop?.source) {
                const topKey = prop.source.split('.')[0].replace('[]', '');
                if (topKey) expectedTopKeys.add(topKey);
            }
        }

        const actualKeys = new Set(Object.keys(rawInput));
        const result = { ...rawInput };

        for (const expectedKey of expectedTopKeys) {
            if (!actualKeys.has(expectedKey)) {
                // This expected key doesn't exist in rawInput
                // Find a key in rawInput that holds an object and could be the match
                for (const actualKey of actualKeys) {
                    if (
                        typeof rawInput[actualKey] === 'object' &&
                        rawInput[actualKey] !== null &&
                        !Array.isArray(rawInput[actualKey]) &&
                        !expectedTopKeys.has(actualKey) // not already a known key
                    ) {
                        console.log(`[MappingEngine] Remapping "${actualKey}" → "${expectedKey}"`);
                        result[expectedKey] = rawInput[actualKey];
                        break;
                    }
                }
            }
        }

        return result;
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

    static applyReverseMappingProfile(data: any, profile: MappingProfile): any {
        if (!profile?.fieldMappings?.length) {
            return data;
        }

        const reverseMappings: FieldMapping[] = profile.fieldMappings.map(fm => ({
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

        // ✅ Strips the collection prefix: "users[].visitor.name" → "visitor.name"
        // But also handles "users[].name" → "name" (flat field, no sub-nesting)
        const stripArrayPrefix = (path: string): string => {
            if (!path) return '';
            // Match "anything[]." at the start and return everything after
            const match = path.match(/^[^[]+\[\]\.(.+)$/);
            if (match) return match[1];
            // If path is just "something[]" with no sub-field
            if (/^[^[]+\[\]$/.test(path)) return '';
            return path;
        };

        // ✅ Determine root - auto-detect array under any top-level key
        let root = externalData;
        if (responseRootPath) {
            root = MappingEngine.getNestedValue(externalData, responseRootPath);
        } else if (Array.isArray(externalData?.data)) {
            root = externalData.data;
        } else if (!Array.isArray(externalData)) {
            // Auto-find the first array in top-level keys (handles "users", "items", etc.)
            const firstArrayKey = Object.keys(externalData || {}).find(k => Array.isArray(externalData[k]));
            if (firstArrayKey) root = externalData[firstArrayKey];
        }

        if (root == null) {
            console.warn('[MappingEngine] Root data is null/empty. Check responseRootPath:', responseRootPath);
            return null;
        }

        const mappings = [...fieldMappings].sort((a, b) => a.order - b.order);

        if (mappings.length === 0) {
            return root;
        }

        // ✅ Pre-compute stripped paths once
        const normalizedMappings = mappings.map(fm => {
            const strippedSource = stripArrayPrefix(fm.sourceField || '');
            const strippedTarget = stripArrayPrefix(fm.myField || '');

            console.log(`[Mapping] "${fm.sourceField}" → stripped source: "${strippedSource}"`);
            console.log(`[Mapping] "${fm.myField}" → stripped target: "${strippedTarget}"`);

            return {
                ...fm,
                strippedSource,
                strippedTarget,
            };
        });

        const allowedFullPaths = new Set(normalizedMappings.map(m => m.strippedTarget).filter(Boolean));

        const mapRow = (row: any): any => {
            const result: any = {};

            for (const fm of normalizedMappings) {
                const { strippedSource, strippedTarget } = fm;

                if (!strippedTarget) continue;

                // ✅ Read from flat source field (e.g., "name", "email", "id")
                const rawValue = strippedSource
                    ? MappingEngine.getNestedValue(row, strippedSource)
                    : undefined;
                // console.log('strippedSource:', JSON.stringify(strippedSource));
                // console.log('strippedTarget:', JSON.stringify(strippedTarget));
                // console.log('rawValue:', JSON.stringify(rawValue));


                console.log(`[Row] Read "${strippedSource}" = ${JSON.stringify(rawValue)} → Write to "${strippedTarget}"`);

                let transformed = rawValue;

                if (
                    fm.transform &&
                    fm.transform !== TransformType.DIRECT &&
                    fm.transform !== TransformType.RENAME
                ) {
                    transformed = resolveTransform(rawValue, fm.transform, fm.transformConfig, row);
                } else {
                    transformed = rawValue ?? fm.defaultValue ?? null;
                }

                if (fm.required && (transformed == null || transformed === '')) {
                    throw new Error(`Required field "${fm.myField}" is missing or empty`);
                }

                // ✅ Write to nested target (e.g., "visitor.name" creates { visitor: { name: ... } })
                MappingEngine.setNestedValue(result, strippedTarget, transformed);
            }

            console.log(`[Row] Final result:`, JSON.stringify(result));

            return strictMode ? MappingEngine.applyStrictFilter(result, allowedFullPaths) : result;
        };

        const mappedData = Array.isArray(root) ? root.map(mapRow) : mapRow(root);

        if (myResponseRootPath) {
            const finalResult: any = {};
            MappingEngine.setNestedValue(finalResult, myResponseRootPath, mappedData);
            return finalResult;
        }

        return mappedData;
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
            sourcesToRemove.add(arrayPath);
        }
        _.set(output, targetPath, value);

        if (sourcePath !== targetPath) {
            sourcesToRemove.add(sourcePath);
        }
    }

    private static removeSourceKeys(output: AnyRecord, sourcesToRemove: Set<string>): void {
        for (const sourcePath of sourcesToRemove) {
            _.unset(output, sourcePath);
        }
    }
}

