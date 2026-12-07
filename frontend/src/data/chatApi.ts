// Stand-in for the DearIvy chat module (built by a teammate, RAG over the student's notes).
// This module only supplies Ivy's mood and the spoiler lock (FR18); replies here are canned.
export interface ChatMessage { from: 'ivy' | 'me'; text: string }

export const suggestions = ['Explain 3NF simply', 'What should I review?', "I'm a bit tired"]

export const greeting: ChatMessage = {
  from: 'ivy',
  text: 'Hi, I’m Ivy. Ask me anything about your notes, or just tell me how you feel.',
}

const canned: [RegExp, string][] = [
  [/3nf|third normal/i, 'In your Lecture 5 slides: a table is in 3NF when every non-key column depends only on the key. If one non-key column decides another, split it into its own table.'],
  [/review|due/i, 'You have 7 cards due. Networking Basics needs the most care right now, so I’d start there and finish with two easy Data Structures cards.'],
  [/tired|sleepy|exhausted/i, 'That’s okay. How about one easy card and then a proper break? Small wins still count tonight.'],
  [/answer|solution/i, 'I’ll keep that one locked until you’ve tried the card yourself. Want a hint instead?'],
  [/glycolysis|atp/i, 'From your Cell Respiration note: glycolysis splits one glucose into two pyruvate in the cytoplasm, for a net gain of two ATP.'],
  [/thank/i, 'Anytime. I’m proud of the work you’re putting in.'],
]

/** Resolves after a short delay so the typing indicator can show. */
export function askIvy(text: string): Promise<string> {
  const hit = canned.find(([re]) => re.test(text))
  const reply = hit ? hit[1] : 'Good question. When the chat module is connected I’ll answer that from your own notes. For now, try asking about 3NF or what to review.'
  return new Promise((res) => setTimeout(() => res(reply), 900 + Math.min(1200, reply.length * 8)))
}
