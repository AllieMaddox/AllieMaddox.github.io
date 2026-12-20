import { useState } from 'react';
import { useStore } from '../state/store';
import { makeBackup } from '../db/backup';
import { localYmd } from '../lib/dates';
import { Button, Card } from './ui';

export function SaveProgress() {
  const { data, updateSettings } = useStore();
  const [saved, setSaved] = useState('');
  const save = () => {
    const filename = `musicianship-backup-${localYmd()}.json`;
    const prompt = 'I have attached my latest Musicianship Project backup. Please verify and store it in my private AllieMaddox/hub-data repository (never the public GitHub Pages repository), then review my piano progress and recommend any necessary curriculum updates. Preserve existing data.';
    const blob = new Blob([JSON.stringify(makeBackup(data), null, 1)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = filename;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    void updateSettings({ lastBackupAt: new Date().toISOString() });
    setSaved(filename);
    window.open(`https://chatgpt.com/?q=${encodeURIComponent(prompt)}`, '_blank', 'noopener,noreferrer');
  };
  return <Card className="space-y-2">
    <h2 className="text-lg">Save my progress</h2>
    <p className="text-sm text-muted">Download a backup and open ChatGPT to update your private progress repository. Nothing is uploaded automatically.</p>
    <Button onClick={save}>Save &amp; send to ChatGPT ↗</Button>
    {saved && <p role="status" className="text-sm text-muted">Attach {saved} in the ChatGPT conversation before sending. Your backup includes practice history, journals and settings.</p>}
  </Card>;
}
