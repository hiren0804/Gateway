import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, useNavigate } from "react-router-dom";
import {
  Plus,
  Loader2,
  Trash2,
  Edit2,
  GitBranch,
  ChevronRight,
  Save,
  Wand2,
  Eye,
  ArrowLeftRight,
  CheckCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import clsx from "clsx";
import {
  profilesApi,
  sourcesApi,
  FieldMapping,
  MappingProfile,
  SchemaField,
} from "../api";
import Modal from "../components/Modal";
import FieldMapper from "../components/FieldMapper";

const EMPTY_PROFILE = {
  name: "",
  internalPath: "",
  description: "",
  mySourceId: "",
  externalSourceId: "",
  responseRootPath: "",
  isActive: true,
};

export default function MappingsPage() {
  const { profileId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<MappingProfile | null>(
    null,
  );
  const [profileForm, setProfileForm] = useState<any>(EMPTY_PROFILE);
  const [selectedId, setSelectedId] = useState<string | null>(
    profileId ?? null,
  );
  const [pendingMappings, setPendingMappings] = useState<
    Partial<FieldMapping>[]
  >([]);
  const [saving, setSaving] = useState(false);
  const [autoMapping, setAutoMapping] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewInput, setPreviewInput] = useState("{}");
  const [previewResult, setPreviewResult] = useState<any>(null);

  const { data: profiles = [], isLoading } = useQuery({
    queryKey: ["profiles"],
    queryFn: profilesApi.list,
  });
  console.log(profiles);

  const { data: sources = [] } = useQuery({
    queryKey: ["sources"],
    queryFn: () => sourcesApi.list(),
  });

  const selectedProfile = profiles.find((p) => p.id === selectedId) ?? null;

  // Schemas from selected profile's sources
  const mySchema: SchemaField[] = selectedProfile?.mySource?.responseSchema
    ? JSON.parse(selectedProfile.mySource.responseSchema)
    : [];
  const extSchema: SchemaField[] = selectedProfile?.externalSource
    ?.responseSchema
    ? JSON.parse(selectedProfile.externalSource.responseSchema)
    : [];

  useEffect(() => {
    if (selectedProfile)
      setPendingMappings(selectedProfile.fieldMappings ?? []);
  }, [selectedId, profiles]);

  useEffect(() => {
    if (profileId) setSelectedId(profileId);
  }, [profileId]);

  const createMut = useMutation({
    mutationFn: profilesApi.create,
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ["profiles"] });
      toast.success("Profile created");
      setSelectedId(p.id);
      closeModal();
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: any) => profilesApi.update(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["profiles"] });
      toast.success("Updated");
      closeModal();
    },
  });

  const deleteMut = useMutation({
    mutationFn: profilesApi.delete,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["profiles"] });
      setSelectedId(null);
      toast.success("Profile deleted");
    },
  });

  const openCreate = () => {
    setEditingProfile(null);
    setProfileForm(EMPTY_PROFILE);
    setModalOpen(true);
  };
  const openEdit = (p: MappingProfile) => {
    setEditingProfile(p);
    setProfileForm(p);
    setModalOpen(true);
  };
  const closeModal = () => {
    setModalOpen(false);
    setEditingProfile(null);
    setProfileForm(EMPTY_PROFILE);
  };

  const handleProfileSubmit = () => {
    if (!profileForm.name?.trim()) return toast.error("Name required");
    if (editingProfile)
      updateMut.mutate({ id: editingProfile.id, data: profileForm });
    else createMut.mutate(profileForm);
  };

  const handleSaveMappings = async () => {
    if (!selectedId) return;
    setSaving(true);
    try {
      await profilesApi.bulkUpsertMappings(selectedId, pendingMappings);
      qc.invalidateQueries({ queryKey: ["profiles"] });
      toast.success("Mappings saved");
    } catch {
      toast.error("Failed to save mappings");
    } finally {
      setSaving(false);
    }
  };

  const handleAutoMap = async () => {
    if (!selectedId) return;
    setAutoMapping(true);
    try {
      const result = await profilesApi.autoMap(selectedId, "fuzzy");
      setPendingMappings(result.suggestions);
      toast.success(`Auto-mapped ${result.matched}/${result.total} fields`);
    } catch (err: any) {
      toast.error(
        err.response?.data?.message ??
        "Auto-map failed — introspect both sources first",
      );
    } finally {
      setAutoMapping(false);
    }
  };

  const handlePreview = async () => {
    if (!selectedId) return;
    try {
      const data = JSON.parse(previewInput);
      const result = await profilesApi.preview(selectedId, data);
      setPreviewResult(result);
    } catch (err: any) {
      if (err instanceof SyntaxError) toast.error("Invalid JSON");
      else toast.error("Preview failed");
    }
  };

  const mappedCount = pendingMappings.filter(
    (m) => m.sourceField || m.transform === "static",
  ).length;

  return (
    <div className="flex h-full">
      {/* Left panel - profile list */}
      <div className="w-64 flex-shrink-0 border-r border-slate-200 bg-white flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-900">Profiles</p>
          <button
            className="btn btn-primary text-xs py-1 px-2"
            onClick={openCreate}
          >
            <Plus size={13} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {isLoading ? (
            <div className="flex justify-center pt-8">
              <Loader2 size={18} className="animate-spin text-slate-300" />
            </div>
          ) : profiles.length === 0 ? (
            <div className="text-center py-8">
              <GitBranch size={24} className="text-slate-300 mx-auto mb-2" />
              <p className="text-xs text-slate-400">No profiles yet</p>
              <button
                className="btn btn-primary text-xs mt-3 mx-auto"
                onClick={openCreate}
              >
                <Plus size={12} /> Create
              </button>
            </div>
          ) : (
            profiles.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelectedId(p.id)}
                className={clsx(
                  "w-full text-left px-3 py-2.5 rounded-lg mb-1 transition-all group",
                  selectedId === p.id
                    ? "bg-blue-50 border border-blue-200"
                    : "hover:bg-slate-50 border border-transparent",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-800 truncate">
                    {p.name}
                  </span>
                  <ChevronRight
                    size={13}
                    className={clsx(
                      "flex-shrink-0 text-slate-300 transition-all",
                      selectedId === p.id && "text-blue-400",
                    )}
                  />
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="badge badge-slate text-[10px]">
                    {p.fieldMappings?.length ?? 0} fields
                  </span>
                  {p.isActive && (
                    <span className="badge badge-green text-[10px]">
                      active
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right panel - mapper */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {!selectedProfile ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <ArrowLeftRight
                size={40}
                className="text-slate-200 mx-auto mb-4"
              />
              <p className="text-slate-400 font-medium">
                Select a mapping profile
              </p>
              <p className="text-sm text-slate-300 mt-1">
                or create one to start mapping fields
              </p>
              <button
                className="btn btn-primary mt-5 mx-auto"
                onClick={openCreate}
              >
                <Plus size={15} /> New Profile
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Profile topbar */}
            <div className="bg-white border-b border-slate-200 px-6 py-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {selectedProfile.name}
                  </h2>
                  {selectedProfile.isActive && (
                    <span className="badge badge-green text-[10px]">
                      active
                    </span>
                  )}
                  {selectedProfile.internalPath && (
                    <span className="badge badge-blue text-[10px] font-mono">
                      /{selectedProfile.internalPath}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-teal-600 font-medium">
                    {selectedProfile.mySource?.name ?? "—"} (your API)
                  </span>
                  <ArrowLeftRight size={11} className="text-slate-300" />
                  <span className="text-xs text-blue-600 font-medium">
                    {selectedProfile.externalSource?.name ?? "—"} (external)
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  className="btn btn-secondary text-xs"
                  onClick={() => setPreviewOpen(true)}
                >
                  <Eye size={13} /> Preview
                </button>
                <button
                  className="btn btn-ghost text-xs"
                  onClick={() => openEdit(selectedProfile)}
                >
                  <Edit2 size={13} /> Edit
                </button>
                <button
                  className="btn btn-danger text-xs"
                  onClick={() => {
                    if (confirm("Delete this profile?"))
                      deleteMut.mutate(selectedProfile.id);
                  }}
                >
                  <Trash2 size={13} />
                </button>
                <button
                  className="btn btn-primary text-xs"
                  onClick={handleSaveMappings}
                  disabled={saving}
                >
                  {saving ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Save size={13} />
                  )}
                  Save mappings
                </button>
              </div>
            </div>

            {/* Schema source header */}
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-2 flex items-center gap-4 text-xs">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-teal-400" />
                <span className="text-slate-600 font-medium">
                  Your middleware fields
                </span>
                {mySchema.length > 0 ? (
                  <span className="badge badge-green">
                    {mySchema.length} detected
                  </span>
                ) : (
                  <span className="badge badge-amber">
                    no schema — run introspect
                  </span>
                )}
              </div>
              <ArrowLeftRight size={13} className="text-slate-300" />
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-blue-400" />
                <span className="text-slate-600 font-medium">
                  External source fields
                </span>
                {extSchema.length > 0 ? (
                  <span className="badge badge-blue">
                    {extSchema.length} detected
                  </span>
                ) : (
                  <span className="badge badge-amber">
                    no schema — run introspect
                  </span>
                )}
              </div>
              <div className="ml-auto flex items-center gap-2">
                {mappedCount > 0 && (
                  <span className="flex items-center gap-1 text-green-600">
                    <CheckCircle size={12} />
                    {mappedCount}/{pendingMappings.length} mapped
                  </span>
                )}
              </div>
            </div>

            {/* Root path config */}
            <div className="bg-white border-b border-slate-200 px-6 py-4 flex flex-col md:flex-row gap-6 md:items-center">
              <div className="flex-1">
                <label className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 mb-1.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />{" "}
                  Source Extraction Path
                </label>
                <input
                  className="input text-xs font-mono w-full shadow-sm max-w-sm"
                  placeholder="e.g. data.items"
                  defaultValue={selectedProfile.responseRootPath ?? ""}
                  onBlur={(e) =>
                    updateMut.mutate({
                      id: selectedProfile.id,
                      data: { responseRootPath: e.target.value },
                    })
                  }
                />
                <p className="text-[10px] text-slate-400 mt-1 max-w-sm leading-tight">
                  Locate the array/object to map from the external API (leave
                  empty for root).
                </p>
              </div>

              <div className="hidden md:block w-px h-10 bg-slate-200" />

              <div className="flex-1">
                <label className="text-xs font-semibold text-teal-700 flex items-center gap-1.5 mb-1.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-teal-500" />{" "}
                  Target Wrapping Path
                </label>
                <input
                  className="input text-xs font-mono w-full shadow-sm border-teal-200 focus:ring-teal-100 max-w-sm"
                  placeholder="e.g. responseResult"
                  defaultValue={selectedProfile.myResponseRootPath ?? ""}
                  onBlur={(e) =>
                    updateMut.mutate({
                      id: selectedProfile.id,
                      data: { myResponseRootPath: e.target.value },
                    })
                  }
                />
                <p className="text-[10px] text-slate-400 mt-1 max-w-sm leading-tight">
                  Wrap the final formatted JSON response into this new object
                  path (optional).
                </p>
              </div>
            </div>

            {/* Mapper body */}
            <div className="flex-1 overflow-y-auto p-6">
              <FieldMapper
                profile={selectedProfile}
                mySchema={mySchema}
                extSchema={extSchema}
                onChange={setPendingMappings}
                onAutoMap={handleAutoMap}
                autoMapLoading={autoMapping}
                disabled={!mySchema.length || !extSchema.length}
              />
            </div>
          </>
        )}
      </div>

      {/* Create/Edit profile modal */}
      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editingProfile ? "Edit Profile" : "New Mapping Profile"}
        size="md"
      >
        <div className="space-y-4">
          <div>
            <label className="label">Profile name *</label>
            <input
              className="input"
              placeholder="Visitor API Mapping"
              value={profileForm.name ?? ""}
              onChange={(e) =>
                setProfileForm((f: any) => ({ ...f, name: e.target.value }))
              }
            />
          </div>
          <div>
            <label className="label">Internal Path (for proxy exposure)</label>
            <input
              className="input font-mono"
              placeholder="/visitors or /api/users"
              value={profileForm.internalPath ?? ""}
              onChange={(e) =>
                setProfileForm((f: any) => ({
                  ...f,
                  internalPath: e.target.value,
                }))
              }
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Expose this profile as proxy endpoint e.g. POST /proxy/
              {profileForm.internalPath}
            </p>
          </div>
          <div>
            <label className="label">Your middleware source</label>
            <select
              className="select"
              value={profileForm.mySourceId ?? ""}
              onChange={(e) =>
                setProfileForm((f: any) => ({
                  ...f,
                  mySourceId: e.target.value,
                }))
              }
            >
              <option value="">Select your source</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.connection?.name})
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-400 mt-1">
              Your middleware API whose field names you want to keep intact
            </p>
          </div>
          <div>
            <label className="label">External source (third-party / DB)</label>
            <select
              className="select"
              value={profileForm.externalSourceId ?? ""}
              onChange={(e) =>
                setProfileForm((f: any) => ({
                  ...f,
                  externalSourceId: e.target.value,
                }))
              }
            >
              <option value="">Select external source</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.connection?.name})
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-400 mt-1">
              The source whose data will be mapped to your field names
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Source extraction path</label>
              <input
                className="input font-mono text-xs placeholder-slate-300"
                placeholder="e.g. data.visitors"
                value={profileForm.responseRootPath ?? ""}
                onChange={(e) =>
                  setProfileForm((f: any) => ({
                    ...f,
                    responseRootPath: e.target.value,
                  }))
                }
              />
              <p className="text-[10px] text-slate-400 mt-1 leading-tight">
                JSON path inside external source response
              </p>
            </div>
            <div>
              <label className="label text-teal-700">
                Target response wrapper
              </label>
              <input
                className="input border-teal-200 font-mono text-xs placeholder-teal-600/30"
                placeholder="e.g. responseResult"
                value={profileForm.myResponseRootPath ?? ""}
                onChange={(e) =>
                  setProfileForm((f: any) => ({
                    ...f,
                    myResponseRootPath: e.target.value,
                  }))
                }
              />
              <p className="text-[10px] text-slate-400 mt-1 leading-tight">
                Optional JSON structure to enclose mapped output
              </p>
            </div>
          </div>
          <div>
            <label className="label">Description</label>
            <input
              className="input"
              value={profileForm.description ?? ""}
              onChange={(e) =>
                setProfileForm((f: any) => ({
                  ...f,
                  description: e.target.value,
                }))
              }
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="profActive"
              checked={profileForm.isActive ?? true}
              onChange={(e) =>
                setProfileForm((f: any) => ({
                  ...f,
                  isActive: e.target.checked,
                }))
              }
            />
            <label htmlFor="profActive" className="text-sm text-slate-700">
              Active
            </label>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-slate-100">
          <button className="btn btn-secondary" onClick={closeModal}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={handleProfileSubmit}
            disabled={createMut.isPending || updateMut.isPending}
          >
            {(createMut.isPending || updateMut.isPending) && (
              <Loader2 size={14} className="animate-spin" />
            )}
            {editingProfile ? "Save Changes" : "Create Profile"}
          </button>
        </div>
      </Modal>

      {/* Preview modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Mapping Preview"
        size="xl"
      >
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">Sample external data (JSON)</label>
            <textarea
              className="input font-mono text-xs h-64 resize-none"
              value={previewInput}
              onChange={(e) => setPreviewInput(e.target.value)}
              placeholder='{"visitor_name": "John Doe", "created_at": "2024-01-01"}'
            />
            <button
              className="btn btn-primary text-xs mt-2"
              onClick={handlePreview}
            >
              <Wand2 size={13} /> Run mapping
            </button>
          </div>
          <div>
            <label className="label">Mapped output</label>
            {previewResult ? (
              <div
                className={clsx(
                  "rounded-xl border p-3 h-64 overflow-auto font-mono text-xs",
                  previewResult.success
                    ? "bg-green-50 border-green-200 text-green-900"
                    : "bg-red-50 border-red-200 text-red-900",
                )}
              >
                {previewResult.success
                  ? JSON.stringify(previewResult.result, null, 2)
                  : `Error: ${previewResult.error}`}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 h-64 flex items-center justify-center text-sm text-slate-400">
                Run mapping to see output
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
