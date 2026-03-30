import { useState, useEffect } from "react";
import { Wand2, RefreshCw } from "lucide-react";
import toast from "react-hot-toast";
import { api } from "../api";
import Modal from "./Modal";
import FieldMapper from "./FieldMapper";

interface SchemaField {
  key: string;
  type: string;
}

interface SchemaCompareModalProps {
  isOpen: boolean;
  direction: "request" | "response";
  fieldId: string;
  internalSchema: any;
  onClose: () => void;
  onApply: (schema: any) => void;
}

const EXAMPLE_INTERNAL = {
  properties: {
    userId: { type: "string" },
    name: { type: "string" },
    email: { type: "string" },
    isActive: { type: "boolean" },
  },
};

const EXAMPLE_EXTERNAL = {
  properties: {
    id: { type: "string" },
    fullName: { type: "string" },
    emailAddress: { type: "string" },
    active: { type: "boolean" },
  },
};

function similarity(s1: string, s2: string): number {
  s1 = s1.toLowerCase().replace(/[^a-z0-9]/g, "");
  s2 = s2.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (s1.length === 0 || s2.length === 0) return 0;
  const matrix = Array(s2.length + 1)
    .fill(null)
    .map(() => Array(s1.length + 1).fill(null));
  for (let i = 0; i <= s1.length; i++) matrix[0][i] = i;
  for (let j = 0; j <= s2.length; j++) matrix[j][0] = j;
  for (let j = 1; j <= s2.length; j++) {
    for (let i = 1; i <= s1.length; i++) {
      if (s1[i - 1] === s2[j - 1]) {
        matrix[j][i] = matrix[j - 1][i - 1];
      } else {
        matrix[j][i] = Math.min(
          matrix[j][i - 1] + 1,
          matrix[j - 1][i] + 1,
          matrix[j - 1][i - 1] + 1,
        );
      }
    }
  }
  return 1 - matrix[s2.length][s1.length] / Math.max(s1.length, s2.length);
}

export default function SchemaCompareModal({
  isOpen,
  direction,
  fieldId,
  internalSchema,
  onClose,
  onApply,
}: SchemaCompareModalProps) {
  const [internalText, setInternalText] = useState("");
  const [externalText, setExternalText] = useState("");
  const [mappings, setMappings] = useState<any[]>([]);
  const [autoMapLoading, setAutoMapLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const intStr = internalSchema
        ? JSON.stringify(internalSchema, null, 2)
        : JSON.stringify(EXAMPLE_INTERNAL, null, 2);
      const extStr = JSON.stringify(EXAMPLE_EXTERNAL, null, 2);
      setInternalText(intStr);
      setExternalText(extStr);
      setMappings([]);
    }
  }, [isOpen, internalSchema]);

  const parseSchema = (text: string) => {
    try {
      return JSON.parse(text);
    } catch {
      return { properties: {} };
    }
  };

  const parsedInternalSchema = parseSchema(internalText);
  const externalSchema = parseSchema(externalText);
  const myFields = Object.keys(parsedInternalSchema.properties || {});
  const extFields = Object.keys(externalSchema.properties || {});

  const handleAutoMap = async () => {
    setAutoMapLoading(true);
    try {
      const newMappings = [];
      for (const myKey of myFields) {
        console.log("MY KEYS", myKey);
        let bestMatch = "";
        let bestScore = 0;
        for (const extKey of extFields) {
          const score = similarity(myKey, extKey);
          if (score > bestScore) {
            bestScore = score;
            bestMatch = extKey;
          }
        }
        if (bestScore > 0.6) {
          newMappings.push({
            myField: myKey,
            sourceField: bestMatch,
            transform: bestScore > 0.85 ? "direct" : "rename",
            required: true,
            order: newMappings.length,
          });
        }
      }
      console.log("new mapping is ", newMappings);
      setMappings(newMappings);
      toast.success(
        `Smart mapped ${newMappings.length}/${Math.min(myFields.length, extFields.length)} fields (threshold 60%)`,
      );
    } catch (err) {
      toast.error("Auto-map error - check schemas");
    } finally {
      setAutoMapLoading(false);
    }
  };

  const generateSchemaFromMappings = (
    mappings: any[],
    myFields: string[],
    extFields: string[],
  ): any => {
    const properties: any = {};

    // Preserve existing properties from textarea
    const parsedInternal = parseSchema(internalText);
    Object.assign(properties, parsedInternal.properties || {});

    mappings.forEach((mapping) => {
      if (mapping.myField && mapping.sourceField) {
        properties[mapping.myField] = {
          source: mapping.sourceField,
          ...(mapping.transform !== "direct" && mapping.transform !== "rename"
            ? { transform: { fn: mapping.transform } }
            : {}),
        };
      }
    });

    return { properties };
  };

  const handleFieldMapperChange = (newMappings: any[]) => {
    setMappings(newMappings);
  };

  const handleApply = () => {
    try {
      const schemaWithMappings = generateSchemaFromMappings(
        mappings,
        myFields,
        extFields,
      );
      onApply(schemaWithMappings);
      toast.success(`Schema applied with ${mappings.length} field mappings!`);
      onClose();
    } catch (err) {
      toast.error("Failed to generate schema from mappings");
      console.error(err);
    }
  };

  const mySchema: SchemaField[] = myFields.map((key) => ({
    key,
    type: (parsedInternalSchema.properties?.[key]?.type || "string") as string,
  }));
  const extSchema: SchemaField[] = extFields.map((key) => ({
    key,
    type: (externalSchema.properties?.[key]?.type || "string") as string,
  }));

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={`${direction.toUpperCase()} Schema Mapper`}
      size="xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <label className="text-sm font-semibold text-slate-900 mb-2 block flex items-center gap-2">
              Your Schema{" "}
              <span className="text-xs bg-teal-100 text-teal-800 px-2 py-0.5 rounded-full">
                Target
              </span>
            </label>
            <textarea
              className="w-full h-40 p-3 border border-slate-200 rounded-lg font-mono text-xs leading-relaxed resize-vertical focus:border-blue-400 focus:ring-1 focus:ring-blue-200"
              value={internalText}
              onChange={(e) => setInternalText(e.target.value)}
            />
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-900 mb-2 block flex items-center gap-2">
              External Schema{" "}
              <span className="text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">
                Source
              </span>
            </label>
            <textarea
              className="w-full h-40 p-3 border border-slate-200 rounded-lg font-mono text-xs leading-relaxed resize-vertical focus:border-blue-400 focus:ring-1 focus:ring-blue-200"
              value={externalText}
              onChange={(e) => setExternalText(e.target.value)}
            />
          </div>
        </div>

        <div className="bg-gradient-to-r from-indigo-50/80 to-emerald-50/80 p-4 rounded-2xl border-2 border-indigo-200/50 backdrop-blur-sm">
          <div className="flex flex-wrap gap-2 mb-4 items-center">
            <button
              className="btn btn-primary px-4 py-1.5 text-sm shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 transition-all"
              onClick={handleAutoMap}
              disabled={
                autoMapLoading ||
                myFields.length === 0 ||
                extFields.length === 0
              }
            >
              {autoMapLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Mapping...
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  Auto Map ({myFields.length} ↔ {extFields.length})
                </>
              )}
            </button>
            {mappings.length > 0 && (
              <button
                className="btn btn-ghost text-sm px-3 py-1.5 hover:bg-slate-100"
                onClick={() => setMappings([])}
              >
                Clear {mappings.length}
              </button>
            )}
            <div className="text-xs text-slate-500 ml-auto">
              Similarity threshold: 60%+ (edit to fine-tune)
            </div>
          </div>

          <FieldMapper
            profile={{ fieldMappings: mappings } as any}
            mySchema={mySchema}
            extSchema={extSchema}
            onChange={handleFieldMapperChange}
            onAutoMap={handleAutoMap}
            autoMapLoading={autoMapLoading}
          />
          {mappings.length > 0 && (
            <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
              <div className="flex items-center gap-2 text-sm text-emerald-800">
                <div className="w-2 h-2 bg-emerald-500 rounded-full" />
                <span>{mappings.length} fields auto-mapped</span>
                <div className="text-xs bg-emerald-100 px-2 py-0.5 rounded-full">
                  Ready to apply →
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
          <button className="btn btn-secondary px-6" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary px-8 shadow-lg"
            onClick={handleApply}
          >
            Apply Schema
          </button>
        </div>
      </div>
    </Modal>
  );
}
