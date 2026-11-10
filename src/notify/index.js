// Push notifications for the dawn-patrol alarm.
//  - ntfy (https://ntfy.sh): free, no account. Install the ntfy app, subscribe to your topic.
//  - generic webhook: JSON POST that Slack ("text") and Discord ("content") both accept.

export async function sendNotification(config, note, fetchImpl = fetch) {
  const n = config.alarm.notify;
  const results = [];
  if (n.ntfyTopic) {
    try {
      const res = await fetchImpl(`${n.ntfyServer.replace(/\/+$/, '')}/${encodeURIComponent(n.ntfyTopic)}`, {
        method: 'POST',
        headers: { Title: note.title, Priority: String(note.priority || 3), Tags: note.tags || 'ocean' },
        body: note.message,
        signal: AbortSignal.timeout(8000),
      });
      results.push({ channel: 'ntfy', ok: res.ok, status: res.status });
    } catch (err) {
      results.push({ channel: 'ntfy', ok: false, error: String(err.message || err) });
    }
  }
  if (n.webhookUrl) {
    try {
      const text = `${note.title}: ${note.message}`;
      const res = await fetchImpl(n.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: note.title, message: note.message, text, content: text }),
        signal: AbortSignal.timeout(8000),
      });
      results.push({ channel: 'webhook', ok: res.ok, status: res.status });
    } catch (err) {
      results.push({ channel: 'webhook', ok: false, error: String(err.message || err) });
    }
  }
  return results;
}

export const hasChannels = (config) => !!(config.alarm.notify.ntfyTopic || config.alarm.notify.webhookUrl);
