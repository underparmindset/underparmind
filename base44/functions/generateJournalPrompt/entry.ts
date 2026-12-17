import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';
import { hasActiveSubscription } from '../../shared/security.ts';

// Generates one personalized journaling prompt for the signed-in player.
// The model call runs server-side; the client only receives the prompt text.
const PROMPTS_PER_DAY = 5;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // This spends paid AI credits: subscribed players only, with a daily cap.
    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized', prompt: null }, { status: 401 });
    if (!hasActiveSubscription(user)) {
      return Response.json({ error: 'An active subscription is required.', prompt: null }, { status: 402 });
    }

    const today = new Date().toISOString().slice(0, 10);
    const usedToday = user.journal_prompt_date === today ? Number(user.journal_prompt_count) || 0 : 0;
    if (usedToday >= PROMPTS_PER_DAY) {
      return Response.json({ error: 'Daily prompt limit reached. Try again tomorrow.', prompt: null }, { status: 429 });
    }
    // Count the attempt before the model call so parallel requests can't skip the cap.
    await base44.asServiceRole.entities.User.update(user.id, {
      journal_prompt_date: today,
      journal_prompt_count: usedToday + 1,
    });

    let progress: any[] = [];
    let entries: any[] = [];
    try {
      [progress, entries] = await Promise.all([
        base44.entities.ModuleProgress.filter({ completed: true }, '-completed_date', 5),
        base44.entities.JournalEntry.list('-entry_date', 5),
      ]);
    } catch (e) {
      console.error('Journal prompt: data load failed:', e);
      return Response.json({ prompt: null });
    }

    // Most recent five completions, newest first; load only those modules.
    const moduleIds = [...new Set((progress || []).map((p) => p.module_id).filter(Boolean))];
    const modules = (await Promise.all(
      moduleIds.map((id) => base44.asServiceRole.entities.GymModule.get(id).catch(() => null))
    )).filter(Boolean);
    const byId = new Map(modules.map((m: any) => [m.id, m]));
    const completedModules = (progress || [])
      .map((p) => byId.get(p.module_id))
      .filter(Boolean)
      .map((m: any) => `${m.title} — ${m.category}, Week ${m.week_number}`);

    const recentEntries = (entries || []).map((e) => ({
      date: e.entry_date,
      prompt: e.prompt,
      text: (e.entry_text || '').slice(0, 300),
    }));

    const prompt = `You are a mental performance coach for junior golfers using the "Under Par Mindset" program. Generate ONE personalized journaling prompt for today.

Context about this golfer:

Recent journal entries (most recent first):
${recentEntries.length ? JSON.stringify(recentEntries, null, 2) : 'No previous entries yet.'}

Mental gym modules completed (most recent first):
${completedModules.length ? JSON.stringify(completedModules, null, 2) : 'No modules completed yet.'}

The 5 mental pillars trained in the program are: Focus, Confidence, Composure, Commitment, and Resilience.

Guidelines:
- Write a single journaling prompt (1-2 sentences max)
- Make it specific and personal based on their history
- If they've been working on a particular pillar, connect to it
- Help them reflect on their mental game, recent rounds, or training
- Don't mention "entries" or "modules" — just ask a thoughtful question
- Keep it encouraging and age-appropriate for a junior golfer

Return only the prompt text.`;

    const response = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      response_json_schema: { type: 'object', properties: { prompt: { type: 'string' } } },
    });

    return Response.json({ prompt: response?.prompt || null });
  } catch (error) {
    console.error('Journal prompt error:', error);
    return Response.json({ prompt: null });
  }
});
