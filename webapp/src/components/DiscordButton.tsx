'use client'

import { FaDiscord } from 'react-icons/fa'

export default function DiscordButton() {
  const url = process.env.NEXT_PUBLIC_DISCORD_URL
  if (!url) return null

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="btn btn-ghost btn-sm hover:bg-base-content/15"
      title="Join our Discord"
    >
      <FaDiscord className="w-4 h-4" />
    </a>
  )
}
