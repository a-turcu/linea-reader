'use client';

import { useState, useRef } from 'react';
import { FiUpload, FiX } from 'react-icons/fi';
import { SUPPORTED_LANGUAGES } from '@/store/settingsStore';

interface ImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (file: File, title: string, sourceLanguage: string, targetLanguage: string) => void;
}

export default function ImportDialog({ isOpen, onClose, onImport }: ImportDialogProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [sourceLanguage, setSourceLanguage] = useState('nl');
  const [targetLanguage, setTargetLanguage] = useState('en');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      // Use filename without extension as default title
      const defaultTitle = file.name.replace(/\.[^/.]+$/, '');
      setTitle(defaultTitle);
    }
  };

  const handleImport = () => {
    if (selectedFile && title) {
      onImport(selectedFile, title, sourceLanguage, targetLanguage);
      handleClose();
    }
  };

  const handleClose = () => {
    setSelectedFile(null);
    setTitle('');
    setSourceLanguage('nl');
    setTargetLanguage('en');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <dialog className="modal modal-open">
      <div className="modal-box">
        <button
          className="btn btn-sm btn-circle btn-ghost absolute right-2 top-2"
          onClick={handleClose}
        >
          <FiX className="w-4 h-4" />
        </button>

        <h3 className="font-bold text-lg mb-4">Import Book</h3>

        {/* File upload area */}
        <div
          className="border-2 border-dashed border-base-300 rounded-lg p-8 text-center cursor-pointer hover:border-primary transition-colors mb-4"
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.epub"
            onChange={handleFileSelect}
            className="hidden"
          />
          <FiUpload className="w-8 h-8 mx-auto mb-2 text-base-content/60" />
          {selectedFile ? (
            <p className="text-sm">{selectedFile.name}</p>
          ) : (
            <p className="text-sm text-base-content/60">
              Click to select a TXT or EPUB file
            </p>
          )}
        </div>

        {/* Title input */}
        <div className="form-control mb-4">
          <label className="label">
            <span className="label-text">Title</span>
          </label>
          <input
            type="text"
            placeholder="Enter book title"
            className="input input-bordered w-full"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        {/* Language selection */}
        <div className="grid grid-cols-2 gap-4 mb-4">
          <div className="form-control">
            <label className="label">
              <span className="label-text">Source Language</span>
            </label>
            <select
              className="select select-bordered w-full"
              value={sourceLanguage}
              onChange={(e) => setSourceLanguage(e.target.value)}
            >
              {SUPPORTED_LANGUAGES.filter(l => l.code !== 'en').map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-control">
            <label className="label">
              <span className="label-text">Target Language</span>
            </label>
            <select
              className="select select-bordered w-full"
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Actions */}
        <div className="modal-action">
          <button className="btn btn-ghost" onClick={handleClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={handleImport}
            disabled={!selectedFile || !title}
          >
            Import
          </button>
        </div>
      </div>
      <form method="dialog" className="modal-backdrop">
        <button onClick={handleClose}>close</button>
      </form>
    </dialog>
  );
}
