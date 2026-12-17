import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { serverError } from '../../shared/security.ts';

const CATEGORIES = ['general', 'billing', 'technical', 'account', 'feature_request'];
const TICKETS_PER_DAY = 10;

// Creates a support ticket and sends the requester their confirmation email.
// Tickets can only be created here (SupportTicket create is admin-only), so the
// rate limit always applies and the requester fields always come from the
// signed-in account.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const payload = await req.json().catch(() => ({}));

    const subject = String(payload.subject || '').trim().slice(0, 200);
    const message = String(payload.message || '').trim().slice(0, 5000);
    const category = CATEGORIES.includes(payload.category) ? payload.category : 'general';
    if (!subject || !message) {
      return Response.json({ error: 'Subject and message are required.' }, { status: 400 });
    }

    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Please sign in to contact support.' }, { status: 401 });

    const Tickets = base44.asServiceRole.entities.SupportTicket;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recent = await Tickets.filter({ requester_id: user.id, created_date: { $gte: since } });
    if (recent.length >= TICKETS_PER_DAY) {
      return Response.json(
        { error: 'You have reached the daily limit for support requests. Please try again tomorrow.' },
        { status: 429 }
      );
    }

    const ticket = await Tickets.create({
      subject,
      message,
      category,
      status: 'open',
      requester_id: user.id,
      user_email: user.email || '',
      user_name: user.first_name || user.full_name || '',
    });

    if (user.email) {
      try {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: user.email,
          subject: `Support Request Received: ${subject}`,
          body: `Hi ${user.first_name || 'there'},\n\nWe've received your support request and our team will get back to you soon.\n\nSubject: ${subject}\nCategory: ${category}\n\nMessage:\n${message}\n\nThanks for reaching out!\nThe Under Par Mindset Team`,
        });
      } catch (emailError) {
        console.error('Support confirmation email failed:', emailError);
      }
    }

    return Response.json({ id: ticket.id });
  } catch (error) {
    return serverError('submitSupportTicket', error);
  }
});
