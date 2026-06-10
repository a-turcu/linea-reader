// scripts/clear-stale-data.ts
//
// Usage: NODE_PATH=webapp/node_modules npx tsx scripts/clear-stale-data.ts
//
// Clears old translation data from Supabase Storage and clears IndexedDB
// translation caches (prompted to the user on next reader load).

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

async function clearAllTranslationsStorage() {
  console.log('Listing users with translation storage...')
  
  const { data: userDirs, error: listError } = await supabase.storage
    .from('translations')
    .list('', { limit: 1000 })
  
  if (listError) {
    console.error('Failed to list translations bucket:', listError.message)
    return
  }

  let deletedCount = 0
  for (const dir of userDirs) {
    if (!dir.name.endsWith('/')) continue
    const userId = dir.name.replace('/', '')
    
    const { data: files } = await supabase.storage
      .from('translations')
      .list(userId, { limit: 1000 })
    
    if (!files || files.length === 0) continue
    
    const filePaths = files.map(f => `${userId}/${f.name}`)
    const { error: deleteError } = await supabase.storage
      .from('translations')
      .remove(filePaths)
    
    if (deleteError) {
      console.error(`Failed to delete translations for user ${userId}:`, deleteError.message)
    } else {
      deletedCount += filePaths.length
      console.log(`  Deleted ${filePaths.length} files for user ${userId}`)
    }
  }
  
  console.log(`Done. Deleted ${deletedCount} translation files.`)
}

async function main() {
  console.log('=== Clearing stale translation data ===')
  await clearAllTranslationsStorage()
  console.log('=== Done ===')
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
