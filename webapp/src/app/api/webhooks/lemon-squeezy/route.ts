import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db/drizzle'
import { subscriptions } from '@/lib/db/schema'

export async function POST(request: NextRequest) {
  const secret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 500 })
  }

  // Verify HMAC signature
  const rawBody = await request.text()
  const signature = request.headers.get('X-Signature') ?? ''

  const hmac = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  const sigBuffer = Buffer.from(signature, 'utf8')
  const hmacBuffer = Buffer.from(hmac, 'utf8')

  if (sigBuffer.length !== hmacBuffer.length || !crypto.timingSafeEqual(sigBuffer, hmacBuffer)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  const event = JSON.parse(rawBody)
  const eventName: string = event.meta?.event_name
  const userId: string | undefined = event.meta?.custom_data?.user_id

  if (!userId) {
    console.error('Webhook missing user_id in custom_data')
    return NextResponse.json({ error: 'Missing user_id' }, { status: 400 })
  }

  const attributes = event.data?.attributes
  if (!attributes) {
    return NextResponse.json({ error: 'Missing attributes' }, { status: 400 })
  }

  if (eventName === 'subscription_created' || eventName === 'subscription_updated' || eventName === 'subscription_cancelled' || eventName === 'subscription_expired' || eventName === 'subscription_paused') {
    await db.insert(subscriptions).values({
      userId,
      lemonSqueezyCustomerId: String(attributes.customer_id),
      lemonSqueezySubscriptionId: String(event.data.id),
      status: attributes.status,
      currentPeriodEnd: attributes.renews_at ? new Date(attributes.renews_at) : null,
    }).onConflictDoUpdate({
      target: subscriptions.userId,
      set: {
        lemonSqueezyCustomerId: String(attributes.customer_id),
        lemonSqueezySubscriptionId: String(event.data.id),
        status: attributes.status,
        currentPeriodEnd: attributes.renews_at ? new Date(attributes.renews_at) : null,
        updatedAt: new Date(),
      },
    })
  }

  return NextResponse.json({ received: true }, { status: 200 })
}
