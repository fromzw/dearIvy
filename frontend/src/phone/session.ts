/**
 * Ending a focus session, from either device. The phone unpairs and goes back to its scan screen without
 * reconnecting by itself, so the laptop's timer stays locked behind the pairing screen until the student pairs
 * again: a remembered phone with Reconnect to my laptop, any other phone by scanning the new code.
 */
export function sessionEndedNotice(where: 'phone' | 'laptop', rememberedLaptop: boolean) {
  const ended = where === 'laptop' ? 'You ended the session on your laptop.' : 'Session ended.'
  return rememberedLaptop
    ? `${ended} Tap Reconnect to my laptop when you’re ready for another.`
    : `${ended} Scan the new code on your laptop when you’re ready for another.`
}
