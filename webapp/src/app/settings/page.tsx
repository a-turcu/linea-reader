'use client'

import { useState } from 'react'
import Link from 'next/link'
import { FiArrowLeft, FiSave, FiDownload, FiTrash2 } from 'react-icons/fi'
import { getApiKey, setApiKey } from '@/lib/apiKeyClient'
import { storageService, clearAllLocalData } from '@/lib/db'
import type { ExportTranslationRecord } from '@/lib/exportData'
import { buildExportPayload, downloadJson, exportFilename } from '@/lib/exportData'

function ApiKeyCard() {
  const [key, setKey] = useState(() => getApiKey())
  const [saved, setSaved] = useState(false)

  async function handleSave() {
    setApiKey(key)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="card bg-base-200 shadow-md">
      <div className="card-body p-6">
        <h2 className="card-title text-lg">LLM API Key</h2>
        <input
          type="password"
          placeholder="gsk_…"
          value={key}
          onChange={e => setKey(e.target.value)}
          className="input input-bordered w-full text-sm"
        />
        <div className="flex gap-2">
          <button
            className="btn btn-primary btn-sm"
            onClick={handleSave}
          >
            <FiSave className="w-4 h-4" />
            {saved ? 'Saved' : 'Save'}
          </button>
        </div>
        <p className="text-xs text-base-content/50">
          Stored in this browser only. Used for translation, definitions, and word chains.
        </p>
      </div>
    </div>
  )
}

function ExportDataCard() {
  const [exporting, setExporting] = useState(false)

  async function handleExport() {
    setExporting(true)
    try {
      const [books, vocabulary, translations] = await Promise.all([
        storageService.getAllBooks(),
        storageService.getAllVocab(),
        storageService.getAllTranslations(),
      ])
      const payload = buildExportPayload({
        books,
        vocabulary,
        translations: translations as ExportTranslationRecord[],
      })
      downloadJson(exportFilename(), payload)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="card bg-base-200 shadow-md">
      <div className="card-body p-6">
        <h2 className="card-title text-lg">Export Data</h2>
        <p className="text-sm text-base-content/70">
          Download all your local data (books, vocabulary, translations) as JSON.
        </p>
        <button
          className="btn btn-primary btn-sm"
          onClick={handleExport}
          disabled={exporting}
        >
          <FiDownload className="w-4 h-4" />
          {exporting ? 'Exporting…' : 'Export JSON'}
        </button>
      </div>
    </div>
  )
}

function DangerZoneCard() {
  const [clearing, setClearing] = useState(false)

  async function handleClear() {
    if (!confirm('Clear all local data? This cannot be undone.')) return
    setClearing(true)
    try {
      await clearAllLocalData()
      window.location.reload()
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="card bg-base-200 shadow-md">
      <div className="card-body p-6">
        <h2 className="card-title text-lg text-error">Danger Zone</h2>
        <p className="text-sm text-base-content/70">
          Delete all locally stored books, vocabulary, translations, and settings.
        </p>
        <button
          className="btn btn-error btn-sm"
          onClick={handleClear}
          disabled={clearing}
        >
          <FiTrash2 className="w-4 h-4" />
          {clearing ? 'Clearing…' : 'Clear all local data'}
        </button>
      </div>
    </div>
  )
}

export default function SettingsPage() {
  return (
    <div className="min-h-screen bg-base-100 py-12 px-4">
      <div className="max-w-lg mx-auto">
        <div className="mb-6">
          <Link href="/library" className="link link-primary text-sm inline-flex items-center gap-1">
            <FiArrowLeft className="w-3 h-3" />
            Back to Library
          </Link>
        </div>

        <h1 className="text-2xl font-bold mb-8">Settings</h1>

        <div className="space-y-4">
          <ApiKeyCard />
          <ExportDataCard />
          <DangerZoneCard />
        </div>

        <div className="mt-8 text-center text-sm text-base-content/50">
          <Link href="/privacy" className="link link-hover">Privacy Policy</Link>
          <span className="mx-2">&middot;</span>
          <Link href="/terms" className="link link-hover">Terms of Service</Link>
        </div>
      </div>
    </div>
  )
}
