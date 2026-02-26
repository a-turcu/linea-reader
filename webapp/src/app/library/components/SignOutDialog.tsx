'use client';

import { FiLogOut } from 'react-icons/fi';

interface SignOutDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export default function SignOutDialog({
  isOpen,
  onClose,
  onConfirm,
}: SignOutDialogProps) {
  if (!isOpen) return null;

  return (
    <dialog className="modal modal-open">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
      />

      {/* Dialog */}
      <div className="modal-box relative overflow-hidden bg-base-100 shadow-2xl border border-base-300/50 max-w-sm">
        {/* Content */}
        <div className="relative">
          {/* Icon header */}
          <div className="flex justify-center mb-4">
            <div className="w-16 h-16 rounded-2xl bg-base-200 flex items-center justify-center">
              <FiLogOut className="w-8 h-8 text-base-content/70" />
            </div>
          </div>

          {/* Title */}
          <h3 className="text-center text-lg font-semibold text-base-content mb-2">
            Sign out?
          </h3>

          {/* Description */}
          <p className="text-center text-sm text-base-content/60 mb-6">
            Your books and progress are saved and will be here when you return.
          </p>

          {/* Actions */}
          <div className="flex gap-3">
            <button
              className="btn btn-ghost flex-1 border-base-300/50"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="btn flex-1 btn-neutral"
              onClick={onConfirm}
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
