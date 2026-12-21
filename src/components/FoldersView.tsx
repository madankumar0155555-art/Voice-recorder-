import { Check, ChevronRight, Folder as FolderIcon, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { Folder, Recording } from '../types/recorder';
import { formatBytes, formatDuration } from '../utils/audioUtils';
import { ConsentModal } from './ConsentModal';

interface FoldersViewProps {
  folders: Folder[];
  recordings: Recording[];
  onCreateFolder: (name: string) => Promise<void>;
  onRenameFolder: (id: string, name: string) => Promise<void>;
  onDeleteFolder: (id: string) => Promise<void>;
  onOpenFolderInLibrary: (folderId: string | 'unfiled') => void;
}

export function FoldersView({
  folders,
  recordings,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onOpenFolderInLibrary,
}: FoldersViewProps) {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Folder | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    await onCreateFolder(clean);
    setNewName('');
  };

  const handleSaveRename = async (id: string) => {
    const clean = editDraft.trim();
    if (clean) {
      await onRenameFolder(id, clean);
    }
    setEditingId(null);
  };

  const statsFor = (folderId: string | null) => {
    const items = recordings.filter((r) => r.folderId === folderId);
    const totalSec = items.reduce((s, r) => s + r.durationSec, 0);
    const totalBytes = items.reduce((s, r) => s + r.sizeBytes, 0);
    return { count: items.length, totalSec, totalBytes };
  };

  const unfiled = statsFor(null);

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F4F1]">
            Folders
          </h1>
          <p className="mt-1 text-sm text-[#62625D] dark:text-[#9A9CA2]">
            Organize meetings, lectures, travel notes, and personal memos.
          </p>
        </div>

        <form onSubmit={(e) => void handleCreate(e)} className="flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New folder name"
            aria-label="New folder name"
            className="min-h-[42px] px-3.5 rounded-xl text-sm bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] text-[#141413] dark:text-[#F4F4F1] placeholder:text-[#8E8E88] focus:outline-none focus:ring-2 focus:ring-[#D93829]/40"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="min-h-[42px] px-4 rounded-xl text-sm font-medium bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] hover:opacity-90 disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Create
          </button>
        </form>
      </div>

      <div className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] divide-y divide-[#ECECE7] dark:divide-[#23252A] overflow-hidden">
        {folders.map((folder) => {
          const st = statsFor(folder.id);
          const isEditing = editingId === folder.id;

          return (
            <div key={folder.id} className="flex items-center justify-between gap-3 px-5 py-4">
              {isEditing ? (
                <div className="flex items-center gap-2 flex-1">
                  <input
                    type="text"
                    autoFocus
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSaveRename(folder.id);
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    aria-label="Rename folder"
                    className="flex-1 min-h-[40px] px-3 rounded-xl text-sm bg-[#F7F7F5] dark:bg-[#111215] border border-[#D93829] text-[#141413] dark:text-[#F4F4F1] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveRename(folder.id)}
                    aria-label="Save folder name"
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] flex items-center justify-center"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    aria-label="Cancel rename"
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-[#F2F2EE] dark:bg-[#22242A] text-[#52524E] dark:text-[#B4B6BC] flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenFolderInLibrary(folder.id)}
                    className="flex items-center gap-3.5 min-w-0 flex-1 text-left min-h-[44px]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#F3F3EF] dark:bg-[#22242A] flex items-center justify-center shrink-0">
                      <FolderIcon className="w-5 h-5 text-[#141413] dark:text-[#F4F4F1]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#141413] dark:text-[#F4F4F1] truncate">
                        {folder.name}
                      </p>
                      <p className="text-xs text-[#62625D] dark:text-[#9A9CA2] font-mono tabular-nums mt-0.5">
                        {st.count} recording{st.count === 1 ? '' : 's'} · {formatDuration(st.totalSec)} · {formatBytes(st.totalBytes)}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(folder.id);
                        setEditDraft(folder.name);
                      }}
                      aria-label={`Rename ${folder.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-xl text-[#62625D] dark:text-[#9A9CA2] hover:bg-[#F2F2EE] dark:hover:bg-[#22242A] flex items-center justify-center"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(folder)}
                      aria-label={`Delete ${folder.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-xl text-[#62625D] dark:text-[#9A9CA2] hover:text-[#C02F21] dark:hover:text-[#F87171] hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFolderInLibrary(folder.id)}
                      aria-label={`Open ${folder.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-xl text-[#8E8E88] flex items-center justify-center"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}

        {/* Unfiled virtual row */}
        <button
          type="button"
          onClick={() => onOpenFolderInLibrary('unfiled')}
          className="w-full flex items-center justify-between gap-3 px-5 py-4 hover:bg-[#F9F9F6] dark:hover:bg-[#1C1E23] text-left transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#F3F3EF] dark:bg-[#22242A] flex items-center justify-center shrink-0">
              <FolderIcon className="w-5 h-5 text-[#787872] dark:text-[#84878E]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#141413] dark:text-[#F4F4F1]">Unfiled Recordings</p>
              <p className="text-xs text-[#62625D] dark:text-[#9A9CA2] font-mono tabular-nums mt-0.5">
                {unfiled.count} recording{unfiled.count === 1 ? '' : 's'} · {formatDuration(unfiled.totalSec)} · {formatBytes(unfiled.totalBytes)}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#8E8E88] shrink-0" />
        </button>
      </div>

      <ConsentModal
        open={deleteTarget !== null}
        title="Delete folder?"
        description={`Deleting "${deleteTarget?.name || ''}" removes the folder only. Recordings inside it will move to Unfiled and will not be deleted.`}
        confirmLabel="Delete Folder"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) void onDeleteFolder(target.id);
        }}
      />
    </div>
  );
}
