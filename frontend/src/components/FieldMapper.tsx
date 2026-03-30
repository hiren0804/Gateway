import { useState, useEffect } from "react";
import {
  ArrowRight,
  Wand2,
  Plus,
  Trash2,
  ChevronDown,
  AlertCircle,
  Settings2,
  GripVertical,
} from "lucide-react";
import clsx from "clsx";
import {
  FieldMapping,
  SchemaField,
  TransformType,
  MappingProfile,
} from "../api";

const TRANSFORMS: { value: TransformType; label: string }[] = [
  { value: "rename", label: "Rename (direct copy)" },
  { value: "direct", label: "Direct" },
  { value: "static", label: "Static value" },
  { value: "template", label: "String template" },
  { value: "js_expr", label: "JS Expression" },
  { value: "date_format", label: "Date format" },
  { value: "number_format", label: "Number format" },
];

interface Props {
  profile: MappingProfile;
  mySchema: SchemaField[];
  extSchema: SchemaField[];
  onChange: (mappings: Partial<FieldMapping>[]) => void;
  onAutoMap: () => void;
  autoMapLoading?: boolean;
  disabled?: boolean;
}

export default function FieldMapper({
  profile,
  mySchema,
  extSchema,
  onChange,
  onAutoMap,
  autoMapLoading,
}: Props) {
  const [rows, setRows] = useState<Partial<FieldMapping>[]>([]);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);

  useEffect(() => {
    if (profile.fieldMappings?.length) {
      setRows(
        [...profile.fieldMappings].sort(
          (a, b) => (a.order ?? 0) - (b.order ?? 0),
        ),
      );
    }
  }, [profile.fieldMappings]);

  const update = (newRows: Partial<FieldMapping>[]) => {
    setRows(newRows);
    onChange(newRows);
  };

  const addRow = () => {
    update([
      ...rows,
      { myField: "", sourceField: "", transform: "rename", order: rows.length },
    ]);
    setExpandedRow(rows.length);
  };

  const removeRow = (i: number) => {
    const next = rows
      .filter((_, idx) => idx !== i)
      .map((r, idx) => ({ ...r, order: idx }));
    update(next);
    setExpandedRow(null);
  };

  const setRowField = (i: number, patch: Partial<FieldMapping>) => {
    const next = rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r));
    update(next);
  };

  const getStatus = (row: Partial<FieldMapping>) => {
    if (!row.myField) return "empty";
    if (!row.sourceField && row.transform !== "static") return "unmapped";
    return "mapped";
  };

  const STATUS_DOT: Record<string, string> = {
    mapped: "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.4)]",
    unmapped: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.4)]",
    empty: "bg-slate-300",
  };

  return (
    <div className="w-full">
      {/* Header row */}
      <div className="grid grid-cols-[auto_1fr_40px_1fr_90px_40px] gap-2 px-4 pb-3 mb-2 border-b border-slate-200/60 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
        <span className="w-5" />
        <span>Your Target API Field</span>
        <span />
        <span>External Source Payload</span>
        <span className="text-center">Transform</span>
        <span />
      </div>

      {mySchema.length === 0 || extSchema.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-4 bg-slate-50/50 border border-dashed border-slate-300 rounded-2xl">
          <AlertCircle size={24} className="text-amber-400 mb-3" />
          <p className="text-sm font-medium text-slate-700 mb-1">
            Schemas needed for auto-mapping.
          </p>
          <p className="text-xs text-slate-500 mb-4 text-center max-w-sm">
            Run{" "}
            <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-xs">
              introspect
            </code>{" "}
            on both sources first, then retry auto-map.
          </p>
          <button
            className="btn btn-secondary shadow-sm text-xs"
            onClick={addRow}
          >
            <Plus size={14} /> Manual Mapping
          </button>
        </div>
      ) : (
        rows.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 px-4 bg-slate-50/50 border border-dashed border-slate-300 rounded-2xl">
            <Wand2 size={24} className="text-blue-400 mb-3" />
            <p className="text-sm font-medium text-slate-700 mb-1">
              No mappings configured yet.
            </p>
            <p className="text-xs text-slate-500 mb-4 text-center max-w-sm">
              Connect fields from the external payload to your middleware
              payload structure.
            </p>
            <div className="flex gap-3">
              <button
                className="btn btn-secondary shadow-sm text-xs"
                onClick={addRow}
              >
                <Plus size={14} /> Add First Field
              </button>
              <button
                className="btn btn-primary text-xs"
                onClick={onAutoMap}
                disabled={autoMapLoading}
              >
                {autoMapLoading ? (
                  <div className="animate-spin w-3 h-3 border-2 border-white rounded-full border-t-transparent" />
                ) : (
                  <Wand2 size={14} />
                )}{" "}
                Auto-map ({mySchema.length} ↔ {extSchema.length})
              </button>
            </div>
          </div>
        )
      )}

      <div className="space-y-2.5">
        {rows.map((row, i) => {
          const status = getStatus(row);
          const isExpanded = expandedRow === i;

          return (
            <div
              key={i}
              className={clsx(
                "group border rounded-[14px] bg-white transition-all duration-200",
                isExpanded
                  ? "border-blue-300 ring-4 ring-blue-50/50 shadow-md"
                  : "border-slate-200/80 hover:border-slate-300 hover:shadow-sm",
              )}
            >
              {/* Main row */}
              <div
                className="grid grid-cols-[auto_1fr_40px_1fr_90px_40px] gap-2 p-3 items-center cursor-pointer"
                onClick={() => setExpandedRow(isExpanded ? null : i)}
              >
                {/* Drag Handle */}
                <div className="w-5 flex justify-center text-slate-300 group-hover:text-slate-400 cursor-grab">
                  <GripVertical size={14} />
                </div>

                {/* My field Input Container */}
                <div className="flex items-center gap-2.5">
                  <div
                    className={clsx(
                      "w-2 h-2 rounded-full flex-shrink-0 transition-colors",
                      STATUS_DOT[status],
                    )}
                  />
                  {mySchema.length > 0 ? (
                    <select
                      className="flex-1 text-xs font-mono font-medium bg-teal-50/40 border border-teal-200/60 text-teal-900 rounded-lg px-3 py-2 focus:outline-none focus:ring-[3px] focus:ring-teal-100 focus:border-teal-400 transition-all shadow-sm cursor-pointer hover:bg-teal-50/70"
                      value={row.myField ?? ""}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setRowField(i, { myField: e.target.value })
                      }
                    >
                      <option value="" disabled>
                        — Select your target field —
                      </option>
                      {mySchema.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.key}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className="flex-1 text-xs font-mono font-medium bg-teal-50/40 border border-teal-200/60 text-teal-900 rounded-lg px-3 py-2 focus:outline-none focus:ring-[3px] focus:ring-teal-100 focus:border-teal-400 transition-all shadow-sm placeholder-teal-600/40"
                      placeholder="e.g. user.profile.name"
                      value={row.myField ?? ""}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setRowField(i, { myField: e.target.value })
                      }
                    />
                  )}
                </div>

                {/* Arrow Connector */}
                <div className="flex justify-center flex-col items-center">
                  <div className="h-[2px] w-6 bg-slate-200 absolute -z-10" />
                  <ArrowRight
                    size={14}
                    className={clsx(
                      "text-slate-400 z-10 bg-white px-0.5",
                      status === "mapped" ? "text-blue-500" : "",
                    )}
                    strokeWidth={2.5}
                  />
                </div>

                {/* External field Input Container */}
                <div className="flex items-center">
                  {extSchema.length > 0 ? (
                    <select
                      className={clsx(
                        "w-full text-xs font-mono font-medium border rounded-lg px-3 py-2 focus:outline-none focus:ring-[3px] focus:ring-blue-100 focus:border-blue-400 transition-all shadow-sm cursor-pointer",
                        row.sourceField
                          ? "bg-blue-50/40 border-blue-200/60 text-blue-900 hover:bg-blue-50/70"
                          : "bg-slate-50/50 border-slate-200/80 text-slate-500 hover:bg-slate-50",
                      )}
                      value={row.sourceField ?? ""}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setRowField(i, { sourceField: e.target.value })
                      }
                    >
                      <option value="" disabled>
                        — Select source field —
                      </option>
                      {extSchema.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.key}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={clsx(
                        "w-full text-xs font-mono font-medium border rounded-lg px-3 py-2 focus:outline-none focus:ring-[3px] focus:ring-blue-100 focus:border-blue-400 transition-all shadow-sm",
                        row.sourceField
                          ? "bg-blue-50/40 border-blue-200/60 text-blue-900 placeholder-blue-700/40"
                          : "bg-slate-50/50 border-slate-200/80 placeholder-slate-400",
                      )}
                      placeholder={
                        row.transform === "static"
                          ? "Static values ignore source"
                          : "e.g. data.items[0].title"
                      }
                      value={row.sourceField ?? ""}
                      disabled={row.transform === "static"}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        setRowField(i, { sourceField: e.target.value })
                      }
                    />
                  )}
                </div>

                {/* Transform pill */}
                <div className="flex justify-center">
                  <span
                    className={clsx(
                      "badge truncate max-w-[85px] !py-1 !px-2 border border-slate-200/60 bg-white",
                      row.transform !== "rename" &&
                        row.transform !== "direct" &&
                        "bg-purple-50/50 text-purple-700 border-purple-200/60",
                    )}
                  >
                    {row.transform ?? "rename"}
                  </span>
                </div>

                {/* Actions / Settings Toggle */}
                <div
                  className="flex items-center justify-end"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    className={clsx(
                      "p-1.5 rounded-lg transition-all",
                      isExpanded
                        ? "bg-blue-100/50 text-blue-600"
                        : "text-slate-400 hover:bg-slate-100 hover:text-slate-600",
                    )}
                    onClick={() => setExpandedRow(isExpanded ? null : i)}
                  >
                    {isExpanded ? (
                      <Settings2 size={16} />
                    ) : (
                      <ChevronDown
                        size={16}
                        className="group-hover:translate-y-[1px] transition-transform"
                      />
                    )}
                  </button>
                </div>
              </div>

              {/* Expanded config Panel */}
              {isExpanded && (
                <div className="border-t border-slate-100 bg-[#FAFAFA] rounded-b-[14px] p-5">
                  <div className="grid grid-cols-[1fr_1fr_auto] gap-6 items-start">
                    {/* Transform Type */}
                    <div>
                      <label className="label text-slate-500">
                        Transform Operation
                      </label>
                      <select
                        className="select shadow-sm"
                        value={row.transform ?? "rename"}
                        onChange={(e) =>
                          setRowField(i, {
                            transform: e.target.value as TransformType,
                          })
                        }
                      >
                        {TRANSFORMS.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Fallback & Validation */}
                    <div>
                      <label className="label text-slate-500">
                        Fallback Configuration
                      </label>
                      <div className="flex gap-3">
                        <input
                          className="input shadow-sm font-mono text-xs w-full"
                          placeholder="Fallback value if null/missing…"
                          value={row.defaultValue ?? ""}
                          onChange={(e) =>
                            setRowField(i, { defaultValue: e.target.value })
                          }
                        />

                        <div
                          className="flex items-center gap-2 shrink-0 px-3 border border-slate-200 rounded-xl bg-white shadow-sm cursor-pointer hover:bg-slate-50 transition-colors"
                          onClick={() =>
                            setRowField(i, {
                              required: !(row.required ?? false),
                            })
                          }
                        >
                          <input
                            type="checkbox"
                            id={`req-${i}`}
                            checked={row.required ?? false}
                            className="cursor-pointer"
                            onChange={(e) =>
                              setRowField(i, { required: e.target.checked })
                            }
                          />
                          <label
                            htmlFor={`req-${i}`}
                            className="text-xs font-semibold text-slate-600 cursor-pointer pointer-events-none"
                          >
                            Required
                          </label>
                        </div>
                      </div>
                    </div>

                    <div className="flex h-[60px] items-end justify-end">
                      <button
                        className="btn btn-ghost hover:bg-rose-50 text-rose-600 hover:text-rose-700 !px-4"
                        onClick={() => removeRow(i)}
                      >
                        <Trash2 size={15} /> Remove
                      </button>
                    </div>
                  </div>

                  {/* Transform-specific config block */}
                  {[
                    "static",
                    "template",
                    "js_expr",
                    "date_format",
                    "number_format",
                  ].includes(row.transform || "") && (
                    <div className="mt-5 p-4 bg-white border border-slate-200/80 rounded-xl shadow-sm">
                      {row.transform === "static" && (
                        <div>
                          <label className="flex items-center gap-2 label text-slate-600 mb-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                            Hardcoded Value
                          </label>
                          <input
                            className="input font-mono text-sm shadow-inner bg-slate-50/50"
                            placeholder="e.g. active, 100, true"
                            value={
                              tryParse(row.transformConfig)?.staticValue ?? ""
                            }
                            onChange={(e) =>
                              setRowField(i, {
                                transformConfig: JSON.stringify({
                                  staticValue: e.target.value,
                                }),
                              })
                            }
                          />
                        </div>
                      )}

                      {row.transform === "template" && (
                        <div>
                          <label className="flex items-center gap-2 label text-slate-600 mb-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                            Dynamic String Template
                          </label>
                          <input
                            className="input font-mono text-sm shadow-inner bg-slate-50/50"
                            placeholder="e.g. Welcome {user.name}, ID: {id}"
                            value={
                              tryParse(row.transformConfig)?.template ?? ""
                            }
                            onChange={(e) =>
                              setRowField(i, {
                                transformConfig: JSON.stringify({
                                  template: e.target.value,
                                }),
                              })
                            }
                          />
                          <p className="text-[10px] text-slate-400 mt-2 font-medium">
                            Wrap exact JSON dot-paths in {"{brackets}"} from the
                            inbound payload.
                          </p>
                        </div>
                      )}

                      {row.transform === "js_expr" && (
                        <div>
                          <label className="flex items-center gap-2 label text-slate-600 mb-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            JavaScript Expression Evaluator
                          </label>
                          <input
                            className="input font-mono text-sm shadow-inner bg-slate-50/50"
                            placeholder="e.g. value ? Number(value) * 10 : 0"
                            value={
                              tryParse(row.transformConfig)?.expression ?? ""
                            }
                            onChange={(e) =>
                              setRowField(i, {
                                transformConfig: JSON.stringify({
                                  expression: e.target.value,
                                }),
                              })
                            }
                          />
                          <p className="text-[10px] text-slate-400 mt-2 font-medium">
                            Use{" "}
                            <code className="bg-slate-100 text-slate-600 px-1 py-0.5 rounded">
                              value
                            </code>{" "}
                            for the current field, or{" "}
                            <code className="bg-slate-100 text-slate-600 px-1 py-0.5 rounded">
                              row
                            </code>{" "}
                            to access the full parent payload object logic.
                          </p>
                        </div>
                      )}

                      {row.transform === "date_format" && (
                        <div>
                          <label className="flex items-center gap-2 label text-slate-600 mb-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                            DateTime Formatter
                          </label>
                          <select
                            className="select shadow-inner bg-slate-50/50"
                            value={
                              tryParse(row.transformConfig)?.format ?? "iso"
                            }
                            onChange={(e) =>
                              setRowField(i, {
                                transformConfig: JSON.stringify({
                                  format: e.target.value,
                                }),
                              })
                            }
                          >
                            <option value="iso">ISO 8601 Strings</option>
                            <option value="date">Date only (YYYY-MM-DD)</option>
                            <option value="timestamp">
                              Unix Milliseconds Timestamp
                            </option>
                          </select>
                        </div>
                      )}

                      {row.transform === "number_format" && (
                        <div>
                          <label className="flex items-center gap-2 label text-slate-600 mb-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-green-500" />
                            Number Formatter
                          </label>
                          <input
                            type="number"
                            className="input shadow-inner bg-slate-50/50"
                            placeholder="Decimal Precision (e.g. 2 for currency)"
                            value={
                              tryParse(row.transformConfig)?.precision ?? ""
                            }
                            onChange={(e) =>
                              setRowField(i, {
                                transformConfig: JSON.stringify({
                                  precision: Number(e.target.value),
                                }),
                              })
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-3 mt-6">
        <button
          className="btn btn-secondary border-slate-200/80 shadow-sm text-xs !px-4 hover:border-slate-300 active:bg-slate-100"
          onClick={addRow}
        >
          <Plus size={15} /> Add Mapping Pair
        </button>
        <button
          className="btn btn-ghost text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50 !px-4 font-semibold"
          onClick={onAutoMap}
          disabled={autoMapLoading}
        >
          {autoMapLoading ? (
            <div className="animate-spin w-3 h-3 border-2 border-blue-600 rounded-full border-t-transparent" />
          ) : (
            <Wand2 size={15} />
          )}
          Auto-Map Smart Match
        </button>

        {rows.filter((r) => !r.sourceField && r.transform !== "static").length >
          0 && (
          <div className="flex items-center gap-2 text-[11px] font-medium bg-amber-50 text-amber-700 px-3 py-1.5 rounded-lg ml-auto border border-amber-200/60 shadow-sm">
            <AlertCircle size={14} />
            Missing{" "}
            {
              rows.filter((r) => !r.sourceField && r.transform !== "static")
                .length
            }{" "}
            source reference(s)
          </div>
        )}
      </div>
    </div>
  );
}

function tryParse(s?: string): any {
  try {
    return s ? JSON.parse(s) : {};
  } catch {
    return {};
  }
}
