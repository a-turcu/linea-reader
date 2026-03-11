'use client';

import { useOnboardingStore } from '@/store/onboardingStore';

export default function WelcomeModal() {
  const { welcomeModalSeen, setWelcomeModalSeen } = useOnboardingStore();

  if (welcomeModalSeen) return null;

  return (
    <dialog className="modal modal-open">
      <div className="modal-box max-w-md">
        <h3 className="font-bold text-lg">Welcome to Interlinear Reader</h3>
        <p className="py-4 text-base-content/80">
          Import an EPUB or text file to start reading in a foreign language with
          translations displayed alongside the original text.
        </p>
        <p className="text-base-content/60 text-sm">
          Once you open a book, a short tutorial will guide you through the reader controls.
        </p>
        <div className="modal-action">
          <button
            className="btn btn-primary"
            onClick={setWelcomeModalSeen}
          >
            Get Started
          </button>
        </div>
      </div>
      <div className="modal-backdrop" onClick={setWelcomeModalSeen}>
        <button className="cursor-default">close</button>
      </div>
    </dialog>
  );
}
